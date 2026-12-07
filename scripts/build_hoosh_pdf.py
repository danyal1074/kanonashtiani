import sys, json, os
import pymupdf

def main():
    # args: <book_dir> <out_pdf> <pages_json>
    if len(sys.argv) < 4:
        sys.exit(1)
    book_dir = sys.argv[1]
    out_pdf = sys.argv[2]
    pages = json.loads(sys.argv[3])
    doc = pymupdf.open()
    added = 0
    for p in pages:
        for ext in ('.jpg', '.jpeg', '.png', '.webp'):
            fp = os.path.join(book_dir, f'page_{int(p)}{ext}')
            if os.path.isfile(fp):
                img = pymupdf.open(fp)
                rect = img[0].rect
                pdf_bytes = img.convert_to_pdf()
                img_pdf = pymupdf.open('pdf', pdf_bytes)
                page = doc.new_page(width=rect.width, height=rect.height)
                page.show_pdf_page(rect, img_pdf, 0)
                img.close()
                img_pdf.close()
                added += 1
                break
    if added == 0:
        sys.stderr.write('No pages found\n')
        sys.exit(2)
    doc.save(out_pdf, deflate=True)
    doc.close()

if __name__ == '__main__':
    main()
