// Canvas-only PDF reader: no native PDF plugin, external service, scripting or annotations.
const base = '/vendor/pdfjs-6.5.438/';
const fa = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
let library;
const getLibrary = () => library ||= import(base + 'pdf.min.mjs').then(pdf => {
  pdf.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  return pdf;
}).catch(error => { library = null; throw error; });

if (typeof customElements !== 'undefined' && !customElements.get('roshd-exam-pdf')) {
  customElements.define('roshd-exam-pdf', class extends HTMLElement {
    connectedCallback() {
      if (this.active) return;
      this.active = true; this.page = 1; this.zoom = 1; this.doc = null; this.revision = 0;
      this.innerHTML = `<div class="epdf">
        <div class="epdf-toolbar" role="group" aria-label="کنترل صفحات PDF">
          <button type="button" class="btn ghost sm" data-pdf-prev disabled aria-label="صفحه قبلی">قبلی</button>
          <span class="epdf-page" data-pdf-page aria-live="polite">در حال آماده‌سازی…</span>
          <button type="button" class="btn ghost sm" data-pdf-next disabled aria-label="صفحه بعدی">بعدی</button>
        </div>
        <div class="epdf-zoom" role="group" aria-label="بزرگ‌نمایی PDF">
          <button type="button" class="btn ghost sm" data-pdf-minus disabled aria-label="کوچک‌نمایی">−</button>
          <button type="button" class="btn ghost sm" data-pdf-fit disabled>اندازه صفحه</button>
          <button type="button" class="btn ghost sm" data-pdf-plus disabled aria-label="بزرگ‌نمایی">+</button>
        </div>
        <div class="epdf-viewport" data-pdf-viewport><div class="epdf-status" role="status" data-pdf-status>در حال بارگذاری دفترچه آزمون…</div><div data-pdf-canvas></div></div>
        <div class="epdf-toolbar epdf-bottom" role="group" aria-label="ورق زدن PDF">
          <button type="button" class="btn ghost sm" data-pdf-prev disabled>صفحه قبلی</button>
          <span data-pdf-page class="epdf-page">…</span>
          <button type="button" class="btn sm" data-pdf-next disabled>صفحه بعدی</button>
        </div>
        <button type="button" class="btn soft sm epdf-retry" data-pdf-retry hidden>تلاش دوباره</button>
      </div>`;
      this.viewport = this.querySelector('[data-pdf-viewport]');
      this.status = this.querySelector('[data-pdf-status]');
      this.canvasSlot = this.querySelector('[data-pdf-canvas]');
      this.retry = this.querySelector('[data-pdf-retry]');
      this.clickHandler = e => {
        const button = e.target.closest('button');
        if (!button || button.disabled) return;
        if (button.hasAttribute('data-pdf-retry')) { this.load(); return; }
        if (!this.doc) return;
        const old = this.page;
        if (button.hasAttribute('data-pdf-prev')) this.page = Math.max(1,this.page-1);
        else if (button.hasAttribute('data-pdf-next')) this.page = Math.min(this.doc.numPages,this.page+1);
        else if (button.hasAttribute('data-pdf-minus')) this.zoom = Math.max(1,this.zoom-.25);
        else if (button.hasAttribute('data-pdf-plus')) this.zoom = Math.min(3,this.zoom+.25);
        else if (button.hasAttribute('data-pdf-fit')) this.zoom = 1;
        else return;
        if (old !== this.page && button.closest('.epdf-bottom')) this.viewport.scrollIntoView({block:'start',behavior:'smooth'});
        this.renderPage();
      };
      this.addEventListener('click',this.clickHandler);
      this.width = 0;
      if (typeof ResizeObserver !== 'undefined') {
        this.resize = new ResizeObserver(() => {
          const width = this.viewport.clientWidth;
          if (!width || Math.abs(width-this.width)<2) return;
          this.width=width;
          if(this.doc) { clearTimeout(this.resizeTimer); this.resizeTimer=setTimeout(()=>this.renderPage(),130); }
        });
        this.resize.observe(this.viewport);
      }
      if (typeof IntersectionObserver !== 'undefined') {
        this.observe = new IntersectionObserver(entries => {
          if (entries.some(e => e.isIntersecting)) { this.observe.disconnect(); this.load(); }
        }, {rootMargin:'500px'});
        this.observe.observe(this);
      } else this.load();
    }
    controls(disabled=false) {
      const total=this.doc?.numPages||0;
      const label=total?`صفحه ${fa(this.page)} از ${fa(total)}`:'در حال آماده‌سازی…';
      for(const node of this.querySelectorAll('[data-pdf-page]')) node.textContent=label;
      const set=(sel,value)=>this.querySelectorAll(sel).forEach(b=>b.disabled=value);
      set('[data-pdf-prev]',disabled||!total||this.page<=1);
      set('[data-pdf-next]',disabled||!total||this.page>=total);
      set('[data-pdf-minus]',disabled||!total||this.zoom<=1);
      set('[data-pdf-plus]',disabled||!total||this.zoom>=3);
      set('[data-pdf-fit]',disabled||!total||this.zoom===1);
    }
    async load() {
      if(!this.active||this.loading) return;
      this.loading=true;this.retry.hidden=true;this.status.hidden=false;
      this.status.textContent='در حال بارگذاری دفترچه آزمون…';this.controls(true);
      this.canvasSlot.replaceChildren();
      const session=Symbol();this.loadSession=session;
      try {
        this.doc=null;
        if(this.task) await this.task.destroy().catch(()=>{});
        const source = new URL(this.dataset.src, location.origin);
        if(source.origin!==location.origin||!/^\/(?:uploads\/[^/]+\.pdf|api\/teacher\/exam-files\/[a-f0-9-]+)$/i.test(source.pathname)) throw new Error('invalid PDF location');
        const pdf=await getLibrary();
        if(!this.active||this.loadSession!==session) return;
        this.pdf=pdf;
        this.task=pdf.getDocument({url:source.href,withCredentials:true,isEvalSupported:false,useSystemFonts:true,useWasm:false,standardFontDataUrl:base+'standard_fonts/',wasmUrl:base+'wasm/',enableXfa:false,disableAutoFetch:true,disableStream:true});
        const doc=await this.task.promise;
        if(!this.active||this.loadSession!==session) return;
        this.doc=doc; this.page=Math.min(this.page,doc.numPages); await this.renderPage();
      } catch(error) {
        if(this.active&&this.loadSession===session) this.error(error);
      } finally { if(this.loadSession===session) this.loading=false; }
    }
    error(error) {
      this.status.hidden=false;
      const code=error?.status;
      this.status.textContent=code===401||code===403?'برای دیدن دفترچه دوباره وارد پنل شوید.':code===404?'فایل دفترچه یافت نشد؛ به معلم اطلاع دهید.':error?.name==='PasswordException'?'این PDF رمز دارد؛ از معلم نسخه بدون رمز بخواهید.':'نمایش PDF ممکن نشد. اینترنت را بررسی کنید و دوباره تلاش کنید یا فایل را دانلود کنید.';
      this.retry.hidden=false;this.controls(true);
    }
    async renderPage() {
      if(!this.doc||!this.active)return;
      const revision=++this.revision;
      this.renderTask?.cancel();
      this.controls(true);this.retry.hidden=true;
      this.status.hidden=false;this.status.textContent=`در حال نمایش صفحه ${fa(this.page)}…`;
      try {
        const page=await this.doc.getPage(this.page);
        if(!this.active||revision!==this.revision)return;
        const unit=page.getViewport({scale:1});
        const width=Math.max(100,this.viewport.clientWidth-16);
        const scale=width/unit.width*this.zoom;
        const view=page.getViewport({scale});
        const dpr=Math.min(window.devicePixelRatio||1,2.5,Math.sqrt(10000000/(view.width*view.height)),8192/Math.max(view.width,view.height));
        const canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.floor(view.width*dpr));canvas.height=Math.max(1,Math.floor(view.height*dpr));
        canvas.style.width=`${Math.floor(view.width)}px`;canvas.style.height=`${Math.floor(view.height)}px`;
        canvas.setAttribute('role','img');canvas.setAttribute('aria-label',`صفحه ${fa(this.page)} از ${this.dataset.name||'دفترچه آزمون'}`);
        this.renderTask=page.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport:view,transform:[dpr,0,0,dpr,0,0],annotationMode:this.pdf.AnnotationMode.DISABLE,background:'#fff'});
        await this.renderTask.promise;
        if(!this.active||revision!==this.revision){canvas.width=0;canvas.height=0;return;}
        const previous=this.canvasSlot.querySelector('canvas');
        if(previous){previous.width=0;previous.height=0;}
        this.canvasSlot.replaceChildren(canvas);
        this.viewport.scrollLeft=0;this.status.hidden=true;this.controls(false);
      } catch(error) {
        if(this.active&&revision===this.revision&&error?.name!=='RenderingCancelledException')this.error(error);
      }
    }
    disconnectedCallback() {
      this.active=false;this.loadSession=null;this.revision++;this.loading=false;
      this.observe?.disconnect();this.resize?.disconnect();clearTimeout(this.resizeTimer);
      this.removeEventListener('click',this.clickHandler);
      this.renderTask?.cancel();this.task?.destroy().catch(()=>{});
      this.task=null;this.doc=null;
      const canvas=this.canvasSlot?.querySelector('canvas');if(canvas){canvas.width=0;canvas.height=0;}
    }
  });
}
