// Roshd Cloud — logo concept builder.
// One geometric source of truth -> SVG (vector) + PNG (GDI+ raster) + gallery.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Text;

public static class LogoBuild
{
    // ---------- brand palette ----------
    static readonly Color C900 = Color.FromArgb(7, 63, 68);
    static readonly Color C800 = Color.FromArgb(10, 90, 95);
    static readonly Color C700 = Color.FromArgb(11, 107, 112);
    static readonly Color C600 = Color.FromArgb(14, 124, 130);
    static readonly Color Amber = Color.FromArgb(255, 211, 38);
    static readonly Color AmberDeep = Color.FromArgb(242, 166, 0);
    static readonly Color Ink = Color.FromArgb(16, 42, 46);
    static readonly Color Gray = Color.FromArgb(92, 114, 119);
    static readonly Color DarkBg = Color.FromArgb(8, 56, 61);
    static readonly Color PaleInk = Color.FromArgb(238, 247, 247);
    static readonly Color PaleGray = Color.FromArgb(157, 183, 186);
    static readonly Color PaleTeal = Color.FromArgb(127, 217, 217);

    // ---------- scene model ----------
    public class Fill
    {
        public bool Solid;
        public Color A, B;
        public RectangleF R;
        public float Ang;
        public static Fill S(Color c) { Fill f = new Fill(); f.Solid = true; f.A = c; return f; }
        // rect + angle degrees (GDI+ convention: 0 = to the right, 90 = downwards)
        public static Fill G(float x, float y, float w, float h, float ang, Color c1, Color c2)
        {
            Fill f = new Fill();
            f.R = new RectangleF(x, y, w, h); f.Ang = ang; f.A = c1; f.B = c2;
            return f;
        }
        public float Cos { get { return (float)Math.Cos(Ang * Math.PI / 180.0); } }
        public float Sin { get { return (float)Math.Sin(Ang * Math.PI / 180.0); } }
        public float Half { get { return (Math.Abs(Cos) * R.Width + Math.Abs(Sin) * R.Height) / 2f; } }
        public float X1 { get { return R.X + R.Width / 2f - Cos * Half; } }
        public float Y1 { get { return R.Y + R.Height / 2f - Sin * Half; } }
        public float X2 { get { return R.X + R.Width / 2f + Cos * Half; } }
        public float Y2 { get { return R.Y + R.Height / 2f + Sin * Half; } }
    }

    public class Part
    {
        public GraphicsPath Path;
        public Fill Area;
        public Fill Stroke;
        public float StrokeW = 0f;
        public Part(GraphicsPath p) { Path = p; }
    }

    public class Group
    {
        public GraphicsPath Clip;
        public List<Part> Parts = new List<Part>();
    }

    // ---------- geometry helpers ----------
    static GraphicsPath RR(float x, float y, float w, float h, float r)
    {
        GraphicsPath p = new GraphicsPath();
        if (r <= 0) { p.AddRectangle(new RectangleF(x, y, w, h)); return p; }
        float d = r * 2;
        p.AddArc(x, y, d, d, 180, 90);
        p.AddArc(x + w - d, y, d, d, 270, 90);
        p.AddArc(x + w - d, y + h - d, d, d, 0, 90);
        p.AddArc(x, y + h - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    static GraphicsPath Ell(float cx, float cy, float rx, float ry)
    {
        GraphicsPath p = new GraphicsPath();
        p.AddEllipse(cx - rx, cy - ry, rx * 2, ry * 2);
        return p;
    }

    // tapered stroke with flat ends, built as a polygon so SVG and GDI+ agree exactly
    static GraphicsPath Taper(float x1, float y1, float x2, float y2, float w1, float w2)
    {
        float dx = x2 - x1, dy = y2 - y1;
        float len = (float)Math.Sqrt(dx * dx + dy * dy);
        float ux = dx / len, uy = dy / len;
        float px = -uy, py = ux;
        PointF[] pts = new PointF[4];
        pts[0] = new PointF(x1 + px * w1 / 2f, y1 + py * w1 / 2f);
        pts[1] = new PointF(x2 + px * w2 / 2f, y2 + py * w2 / 2f);
        pts[2] = new PointF(x2 - px * w2 / 2f, y2 - py * w2 / 2f);
        pts[3] = new PointF(x1 - px * w1 / 2f, y1 - py * w1 / 2f);
        GraphicsPath p = new GraphicsPath();
        p.AddPolygon(pts);
        return p;
    }

    static GraphicsPath Rotate(GraphicsPath p, float deg, float cx, float cy)
    {
        Matrix m = new Matrix();
        m.RotateAt(deg, new PointF(cx, cy));
        p.Transform(m);
        return p;
    }

    static GraphicsPath MonogramR()
    {
        float cx = 238, cy = 200, r = 88, stemL = 150, stemR = 200, top = 112, bottom = 400;
        GraphicsPath p = new GraphicsPath(FillMode.Winding);
        p.StartFigure();
        p.AddLine(stemL, top, cx, top);
        p.AddArc(cx - r, cy - r, 2 * r, 2 * r, 270, 180);
        double th = Math.Acos((stemR - cx) / r) * 180.0 / Math.PI;
        p.AddArc(cx - r, cy - r, 2 * r, 2 * r, 90, (float)(th - 90));
        float ey = cy + (float)(r * Math.Sin(th * Math.PI / 180.0));
        p.AddLine(stemR, ey, stemR, bottom);
        p.AddLine(stemR, bottom, stemL, bottom);
        p.CloseFigure();

        float cr = 36, k = 0.5523f * cr;
        p.StartFigure();
        p.AddBezier(cx + cr, cy, cx + cr, cy - k, cx + k, cy - cr, cx, cy - cr);
        p.AddBezier(cx, cy - cr, cx - k, cy - cr, cx - cr, cy - k, cx - cr, cy);
        p.AddBezier(cx - cr, cy, cx - cr, cy + k, cx - k, cy + cr, cx, cy + cr);
        p.AddBezier(cx, cy + cr, cx + k, cy + cr, cx + cr, cy + k, cx + cr, cy);
        p.CloseFigure();
        return p;
    }
    // ---------- icons (512 x 512) ----------
    static List<Group> IconA()
    {
        List<Group> s = new List<Group>();
        Group g = new Group();

        // amber leg: starts on the bowl edge, tapers to a chisel cut on the baseline
        Part leg = new Part(Taper(268, 258, 398, 400, 50, 24));
        leg.Area = Fill.G(262, 252, 142, 154, 49, Amber, AmberDeep);
        g.Parts.Add(leg);

        // stem + bowl as one outline, counter as a reversed subpath
        Part body = new Part(MonogramR());
        body.Area = Fill.S(C700); g.Parts.Add(body);

        s.Add(g);
        return s;
    }

    static List<Group> IconB()
    {
        List<Group> s = new List<Group>();
        Group g = new Group();

        // sprout first so its base tucks behind the cloud
        Fill leaf = Fill.G(160, 108, 190, 220, 90, Amber, AmberDeep);
        Part stemB = new Part(RR(247, 150, 18, 172, 9)); stemB.Area = leaf; g.Parts.Add(stemB);

        GraphicsPath l1 = new GraphicsPath();
        l1.AddBezier(247, 192, 208, 198, 178, 178, 168, 136);
        l1.AddBezier(168, 136, 194, 122, 238, 146, 247, 192);
        l1.CloseFigure();
        Part lp = new Part(l1); lp.Area = leaf; g.Parts.Add(lp);

        GraphicsPath l2 = new GraphicsPath();
        l2.AddBezier(265, 172, 303, 176, 330, 158, 338, 110);
        l2.AddBezier(338, 110, 308, 98, 274, 126, 265, 172);
        l2.CloseFigure();
        Part rp = new Part(l2); rp.Area = leaf; g.Parts.Add(rp);

        // cloud
        Fill cloud = Fill.G(104, 210, 300, 180, 90, C600, C800);
        Part p1 = new Part(RR(108, 300, 296, 86, 43)); p1.Area = cloud; g.Parts.Add(p1);
        Part p2 = new Part(Ell(178, 306, 58, 58)); p2.Area = cloud; g.Parts.Add(p2);
        Part p3 = new Part(Ell(258, 286, 72, 72)); p3.Area = cloud; g.Parts.Add(p3);
        Part p4 = new Part(Ell(340, 306, 56, 56)); p4.Area = cloud; g.Parts.Add(p4);

        s.Add(g);
        return s;
    }

    static List<Group> IconC()
    {
        List<Group> s = new List<Group>();
        Group g = new Group();
        Part tile = new Part(RR(0, 0, 512, 512, 118));
        tile.Area = Fill.G(0, 0, 512, 512, 45, Color.FromArgb(23, 160, 168), Color.FromArgb(10, 86, 91));
        g.Parts.Add(tile);

        Group inner = new Group();
        inner.Clip = RR(0, 0, 512, 512, 118);


        GraphicsPath ring = Rotate(Ell(256, 306, 176, 120), -14, 256, 306);
        Part rp = new Part(ring);
        rp.Stroke = Fill.S(Color.FromArgb(38, 255, 255, 255));
        rp.StrokeW = 7;
        inner.Parts.Add(rp);

        Part b1 = new Part(RR(148, 292, 54, 100, 27)); b1.Area = Fill.S(Color.FromArgb(140, 255, 255, 255)); inner.Parts.Add(b1);
        Part b2 = new Part(RR(228, 240, 54, 152, 27)); b2.Area = Fill.S(Color.FromArgb(216, 255, 255, 255)); inner.Parts.Add(b2);
        Part b3 = new Part(RR(308, 178, 54, 214, 27)); b3.Area = Fill.S(Amber); inner.Parts.Add(b3);

        s.Add(g); s.Add(inner);
        return s;
    }

    // ---------- text ----------
    static StringFormat Rtl()
    {
        StringFormat f = new StringFormat(StringFormatFlags.DirectionRightToLeft);
        f.Alignment = StringAlignment.Near;
        f.LineAlignment = StringAlignment.Near;
        f.FormatFlags |= StringFormatFlags.NoWrap;
        return f;
    }

    static GraphicsPath TextPath(string text, FontFamily fam, FontStyle st, float size)
    {
        GraphicsPath p = new GraphicsPath();
        p.AddString(text, fam, (int)st, size, new PointF(0, 0), Rtl());
        return p;
    }

    static float Width(string text, FontFamily fam, FontStyle st, float size)
    {
        if (text.Trim().Length == 0) return size * 0.26f;
        GraphicsPath p = TextPath(text, fam, st, size);
        float w = p.GetBounds().Width;
        p.Dispose();
        return w;
    }

    // right edge at rightX, ink top at topY
    static void PlaceBox(GraphicsPath p, float rightX, float topY)
    {
        RectangleF b = p.GetBounds();
        Matrix m = new Matrix();
        m.Translate(rightX - b.Right, topY - b.Top);
        p.Transform(m);
    }

    static List<Part> SpacedText(string text, FontFamily fam, FontStyle st, float size, float tracking, float rightX, float topY, Color color)
    {
        List<Part> parts = new List<Part>();
        float total = 0;
        List<GraphicsPath> glyphs = new List<GraphicsPath>();
        for (int i = 0; i < text.Length; i++)
        {
            string ch = text.Substring(i, 1);
            if (ch.Trim().Length == 0) { glyphs.Add(null); total += size * 0.30f + tracking; continue; }
            GraphicsPath gp = TextPath(ch, fam, st, size);
            glyphs.Add(gp);
            total += gp.GetBounds().Width + tracking;
        }
        total -= tracking;
        float x = rightX - total;
        foreach (GraphicsPath gp in glyphs)
        {
            if (gp == null) { x += size * 0.30f + tracking; continue; }
            RectangleF b = gp.GetBounds();
            Matrix m = new Matrix();
            m.Translate(x - b.Left, topY - b.Top);
            gp.Transform(m);
            Part p = new Part(gp);
            p.Area = Fill.S(color);
            parts.Add(p);
            x += b.Width + tracking;
        }
        return parts;
    }

    // ---------- lockup ----------
    public class Lockup
    {
        public List<Group> Scene;
        public float W, H;
    }

    static void ScalePath(GraphicsPath p, float k, float dx, float dy)
    {
        Matrix m = new Matrix();
        m.Translate(dx, dy);
        m.Scale(k, k);
        p.Transform(m);
    }

    static Lockup MakeLockup(List<Group> icon, bool dark, bool tagline, bool latin)
    {
        FontFamily fam = new FontFamily("Segoe UI");
        float wordSize = 92f, tagSize = 25f, latSize = 19f;
        float iconSize = 176f, padL = 80f, padR = 80f, gapIcon = 52f;
        float topWord = 84f, topTag = 196f, topLat = 238f;

        float w1 = Width("رشد", fam, FontStyle.Bold, wordSize);
        float gapWord = wordSize * 0.19f;
        float w2 = Width("کلاد", fam, FontStyle.Bold, wordSize);
        float wWord = w1 + gapWord + w2;
        float wTag = tagline ? Width("پلتفرم آموزش و پرورش نخبگان", fam, FontStyle.Regular, tagSize) : 0f;
        float wLat = latin ? Width("ROSHD CLOUD", fam, FontStyle.Bold, latSize) + 10 * 4f : 0f;
        float textW = Math.Max(wWord, Math.Max(wTag, wLat));

        float W = padL + textW + gapIcon + iconSize + padR;
        float H = 330f;
        float iconX = W - padR - iconSize;
        float iconY = (H - iconSize) / 2f - 6f;
        float textRight = iconX - gapIcon;

        List<Group> scene = new List<Group>();
        float k = iconSize / 512f;
        foreach (Group g0 in icon)
        {
            Group g = new Group();
            if (g0.Clip != null) { GraphicsPath cp = (GraphicsPath)g0.Clip.Clone(); ScalePath(cp, k, iconX, iconY); g.Clip = cp; }
            foreach (Part p0 in g0.Parts)
            {
                GraphicsPath np = (GraphicsPath)p0.Path.Clone();
                ScalePath(np, k, iconX, iconY);
                Part p = new Part(np);
                p.Area = p0.Area; p.Stroke = p0.Stroke; p.StrokeW = p0.StrokeW * k;
                g.Parts.Add(p);
            }
            scene.Add(g);
        }

        Group tg = new Group();
        Color cInk = dark ? PaleInk : Ink;
        Color cTeal = dark ? PaleTeal : C700;
        Color cGray = dark ? PaleGray : Gray;

        GraphicsPath p1 = TextPath("رشد", fam, FontStyle.Bold, wordSize);
        PlaceBox(p1, textRight, topWord);
        Part part1 = new Part(p1); part1.Area = Fill.S(cInk); tg.Parts.Add(part1);

        GraphicsPath p2 = TextPath("کلاد", fam, FontStyle.Bold, wordSize);
        PlaceBox(p2, textRight - w1 - gapWord, topWord);
        Part part2 = new Part(p2); part2.Area = Fill.S(cTeal); tg.Parts.Add(part2);

        if (tagline)
        {
            GraphicsPath p3 = TextPath("پلتفرم آموزش و پرورش نخبگان", fam, FontStyle.Regular, tagSize);
            PlaceBox(p3, textRight, topTag);
            Part part3 = new Part(p3); part3.Area = Fill.S(cGray); tg.Parts.Add(part3);
        }
        if (latin)
        {
            foreach (Part lp in SpacedText("ROSHD CLOUD", fam, FontStyle.Bold, latSize, 4f, textRight, topLat, cTeal)) tg.Parts.Add(lp);
        }
        scene.Add(tg);

        Lockup l = new Lockup(); l.Scene = scene; l.W = W; l.H = H;
        return l;
    }

    // ---------- raster ----------
    static Bitmap Render(List<Group> scene, float w, float h, Color bg, int ss, float zoom)
    {
        int W = (int)Math.Round(w * ss), H = (int)Math.Round(h * ss);
        Bitmap bmp = new Bitmap(W, H, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(bmp))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.CompositingQuality = CompositingQuality.HighQuality;
            g.Clear(bg);
            g.ScaleTransform(ss * zoom, ss * zoom);
            foreach (Group grp in scene)
            {
                if (grp.Clip != null) g.SetClip(grp.Clip); else g.ResetClip();
                foreach (Part p in grp.Parts)
                {
                    if (p.Area != null) using (Brush b = BrushFor(p.Area)) g.FillPath(b, p.Path);
                    if (p.Stroke != null)
                    {
                        using (Brush b = BrushFor(p.Stroke))
                        using (Pen pen = new Pen(b, p.StrokeW))
                        {
                            pen.StartCap = LineCap.Round;
                            pen.EndCap = LineCap.Round;
                            pen.LineJoin = LineJoin.Round;
                            g.DrawPath(pen, p.Path);
                        }
                    }
                }
            }
        }
        if (ss == 1) return bmp;
        Bitmap outb = new Bitmap((int)Math.Round(w), (int)Math.Round(h), PixelFormat.Format32bppArgb);
        using (Graphics g2 = Graphics.FromImage(outb))
        {
            g2.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g2.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g2.SmoothingMode = SmoothingMode.AntiAlias;
            g2.DrawImage(bmp, new Rectangle(0, 0, outb.Width, outb.Height));
        }
        bmp.Dispose();
        return outb;
    }

    static Brush BrushFor(Fill f)
    {
        if (f.Solid) return new SolidBrush(f.A);
        return new LinearGradientBrush(f.R, f.A, f.B, f.Ang);
    }

    // ---------- svg ----------
    static string N(float v) { return v.ToString("0.##", CultureInfo.InvariantCulture); }
    static string Hex(Color c) { return string.Format("#{0:X2}{1:X2}{2:X2}", c.R, c.G, c.B); }

    static string D(GraphicsPath p)
    {
        StringBuilder sb = new StringBuilder();
        PointF[] pts = p.PathPoints;
        byte[] types = p.PathTypes;
        bool open = false;
        for (int i = 0; i < pts.Length; i++)
        {
            int t = types[i] & 0x07;
            if (t == 0)
            {
                if (open) sb.Append("Z ");
                sb.Append("M" + N(pts[i].X) + " " + N(pts[i].Y) + " ");
                open = true;
            }
            else if (t == 1)
            {
                sb.Append("L" + N(pts[i].X) + " " + N(pts[i].Y) + " ");
            }
            else if (t == 3)
            {
                sb.Append("C" + N(pts[i].X) + " " + N(pts[i].Y) + " "
                             + N(pts[i + 1].X) + " " + N(pts[i + 1].Y) + " "
                             + N(pts[i + 2].X) + " " + N(pts[i + 2].Y) + " ");
                i += 2;
            }
        }
        if (open) sb.Append("Z");
        return sb.ToString().Trim();
    }

    static string Svg(List<Group> scene, float w, float h)
    {
        StringBuilder defs = new StringBuilder();
        StringBuilder body = new StringBuilder();
        int gi = 0, fillId = 0;
        foreach (Group grp in scene)
        {
            StringBuilder inner = new StringBuilder();
            string clipAttr = "";
            if (grp.Clip != null)
            {
                string cid = "c" + gi.ToString();
                defs.Append("<clipPath id=\"" + cid + "\"><path d=\"" + D(grp.Clip) + "\"/></clipPath>");
                clipAttr = " clip-path=\"url(#" + cid + ")\"";
            }
            foreach (Part p in grp.Parts)
            {
                string fillAttr = "none", strokeAttr = "";
                StringBuilder op = new StringBuilder();
                if (p.Area != null)
                {
                    if (p.Area.Solid)
                    {
                        fillAttr = Hex(p.Area.A);
                        if (p.Area.A.A < 255) op.Append(" fill-opacity=\"" + N(p.Area.A.A / 255f) + "\"");
                    }
                    else
                    {
                        string id = "g" + (fillId++).ToString();
                        defs.Append("<linearGradient id=\"" + id + "\" gradientUnits=\"userSpaceOnUse\" x1=\""
                            + N(p.Area.X1) + "\" y1=\"" + N(p.Area.Y1) + "\" x2=\"" + N(p.Area.X2) + "\" y2=\"" + N(p.Area.Y2) + "\">"
                            + "<stop offset=\"0\" stop-color=\"" + Hex(p.Area.A) + "\" stop-opacity=\"" + N(p.Area.A.A / 255f) + "\"/>"
                            + "<stop offset=\"1\" stop-color=\"" + Hex(p.Area.B) + "\" stop-opacity=\"" + N(p.Area.B.A / 255f) + "\"/>"
                            + "</linearGradient>");
                        fillAttr = "url(#" + id + ")";
                    }
                }
                if (p.Stroke != null)
                {
                    string sc, so = "";
                    if (p.Stroke.Solid)
                    {
                        sc = Hex(p.Stroke.A);
                        if (p.Stroke.A.A < 255) so = " stroke-opacity=\"" + N(p.Stroke.A.A / 255f) + "\"";
                    }
                    else
                    {
                        string id = "g" + (fillId++).ToString();
                        defs.Append("<linearGradient id=\"" + id + "\" gradientUnits=\"userSpaceOnUse\" x1=\""
                            + N(p.Stroke.X1) + "\" y1=\"" + N(p.Stroke.Y1) + "\" x2=\"" + N(p.Stroke.X2) + "\" y2=\"" + N(p.Stroke.Y2) + "\">"
                            + "<stop offset=\"0\" stop-color=\"" + Hex(p.Stroke.A) + "\"/>"
                            + "<stop offset=\"1\" stop-color=\"" + Hex(p.Stroke.B) + "\"/>"
                            + "</linearGradient>");
                        sc = "url(#" + id + ")";
                    }
                    strokeAttr = " stroke=\"" + sc + "\" stroke-width=\"" + N(p.StrokeW) + "\" stroke-linecap=\"round\" stroke-linejoin=\"round\"" + so;
                }
                inner.Append("<path d=\"" + D(p.Path) + "\" fill=\"" + fillAttr + "\"" + op + strokeAttr + "/>");
            }
            body.Append("<g" + clipAttr + ">" + inner + "</g>");
            gi++;
        }
        StringBuilder svg = new StringBuilder();
        svg.Append("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + N(w) + " " + N(h)
            + "\" width=\"" + N(w) + "\" height=\"" + N(h) + "\" fill-rule=\"evenodd\">");
        if (defs.Length > 0) svg.Append("<defs>" + defs + "</defs>");
        svg.Append(body);
        svg.Append("</svg>");
        return svg.ToString();
    }

    // ---------- output ----------
    static void Save(Bitmap b, string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        b.Save(path, ImageFormat.Png);
        b.Dispose();
    }

    static void WriteText(string path, string content)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.WriteAllText(path, content, new UTF8Encoding(false));
    }

    public static string Debug()
    {
        FontFamily fam = new FontFamily("Segoe UI");
        GraphicsPath a = TextPath("رشد", fam, FontStyle.Bold, 104f);
        RectangleF ba = a.GetBounds();
        GraphicsPath b = TextPath("کلاد", fam, FontStyle.Bold, 104f);
        RectangleF bb = b.GetBounds();
        GraphicsPath t = TextPath("پلتفرم آموزش و پرورش نخبگان", fam, FontStyle.Regular, 27f);
        RectangleF bt = t.GetBounds();
        return string.Format("roshd {0}x{1} right={2} | kelad {3}x{4} right={5} | tag {6}x{7}",
            ba.Width, ba.Height, ba.Right, bb.Width, bb.Height, bb.Right, bt.Width, bt.Height);
    }
    public static string Run(string root)
    {
        string logo = Path.Combine(root, "brand", "logo");
        string png = Path.Combine(logo, "png");
        Directory.CreateDirectory(logo); Directory.CreateDirectory(png);

        List<KeyValuePair<string, List<Group>>> icons = new List<KeyValuePair<string, List<Group>>>();
        icons.Add(new KeyValuePair<string, List<Group>>("a-r-monogram", IconA()));
        icons.Add(new KeyValuePair<string, List<Group>>("b-cloud-sprout", IconB()));
        icons.Add(new KeyValuePair<string, List<Group>>("c-growth-badge", IconC()));

        StringBuilder log = new StringBuilder();
        foreach (KeyValuePair<string, List<Group>> kv in icons)
        {
            WriteText(Path.Combine(logo, "icon-" + kv.Key + ".svg"), Svg(kv.Value, 512, 512));
            Save(Render(kv.Value, 1024, 1024, Color.White, 1, 2f), Path.Combine(png, "icon-" + kv.Key + "-1024.png"));
            Save(Render(kv.Value, 1024, 1024, DarkBg, 1, 2f), Path.Combine(png, "icon-" + kv.Key + "-1024-dark.png"));

            Lockup lk = MakeLockup(kv.Value, false, true, true);
            Lockup lkDark = MakeLockup(kv.Value, true, true, true);
            Lockup lkPlain = MakeLockup(kv.Value, false, false, false);
            WriteText(Path.Combine(logo, "lockup-" + kv.Key + ".svg"), Svg(lk.Scene, lk.W, lk.H));
            WriteText(Path.Combine(logo, "lockup-" + kv.Key + "-dark.svg"), Svg(lkDark.Scene, lkDark.W, lkDark.H));
            WriteText(Path.Combine(logo, "lockup-" + kv.Key + "-plain.svg"), Svg(lkPlain.Scene, lkPlain.W, lkPlain.H));

            float scale = 1520f / lk.W;
            Save(Render(lk.Scene, lk.W * scale, lk.H * scale, Color.White, 1, scale), Path.Combine(png, "lockup-" + kv.Key + "-1520.png"));
            Save(Render(lkDark.Scene, lkDark.W * scale, lkDark.H * scale, DarkBg, 1, scale), Path.Combine(png, "lockup-" + kv.Key + "-1520-dark.png"));
            log.AppendLine(kv.Key + "  lockup " + N(lk.W) + "x" + N(lk.H));
        }

        // gallery: three icons with captions
        float pad = 56f, cellW = 470f, ic = 300f, capH = 100f;
        float GW = pad * 2 + cellW * 3, GH = pad * 2 + ic + capH;
        List<Group> gal = new List<Group>();
        FontFamily fam = new FontFamily("Segoe UI");
        string[] titles = { "A — مونوگرام R", "B — ابر و جوانه", "C — نشان رشد" };
        for (int i = 0; i < 3; i++)
        {
            List<Group> sc = icons[i].Value;
            float cx = pad + cellW * i + (cellW - ic) / 2f;
            float cy = pad;
            float k = ic / 512f;
            foreach (Group g0 in sc)
            {
                Group g = new Group();
                if (g0.Clip != null) { GraphicsPath cp = (GraphicsPath)g0.Clip.Clone(); ScalePath(cp, k, cx, cy); g.Clip = cp; }
                foreach (Part p0 in g0.Parts)
                {
                    GraphicsPath np = (GraphicsPath)p0.Path.Clone();
                    ScalePath(np, k, cx, cy);
                    Part p = new Part(np);
                    p.Area = p0.Area; p.Stroke = p0.Stroke; p.StrokeW = p0.StrokeW * k;
                    g.Parts.Add(p);
                }
                gal.Add(g);
            }
            Group tg = new Group();
            GraphicsPath t = TextPath(titles[i], fam, FontStyle.Bold, 28f);
            float tw = t.GetBounds().Width;
            PlaceBox(t, cx + ic / 2f + tw / 2f, cy + ic + 44f);
            Part tp = new Part(t); tp.Area = Fill.S(Ink); tg.Parts.Add(tp);
            gal.Add(tg);
        }
        Save(Render(gal, GW, GH, Color.White, 2, 1f), Path.Combine(root, "brand", "concepts.png"));

        return log.ToString();
    }
}
