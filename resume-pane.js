/* Resume links open the PDF in a large pane on the page, with Open in new tab and Download, instead of a new tab.
   Load it after content.js. It picks up every link to CONTENT.links.resume, including ones a page builds later.
   The links keep their href, so a modified click (or a browser without <dialog>) still opens a new tab.
   Theme it per page with --cvp-bg, --cvp-ink, --cvp-mute, --cvp-line, --cvp-acc, --cvp-acc-ink and --cvp-font,
   and name it with data-title on the script tag. Inside a same-origin iframe (a climb stop) it opens the parent's pane. */
(() => {
  if (window.ResumePane) return;
  const me = document.currentScript, ROOT = new URL('.', me.src), title = me.dataset.title || 'Resume';
  const pdf = () => {
    const r = window.CONTENT && CONTENT.links && CONTENT.links.resume;
    return r ? new URL(r, ROOT) : null;
  };
  const isResume = a => {
    const p = pdf();
    if (!p || !a.href) return false;
    try { const u = new URL(a.href, location.href); return u.origin === p.origin && u.pathname === p.pathname; } catch (e) { return false; }
  };
  const parentPane = () => { try { return window.parent !== window && window.parent.ResumePane; } catch (e) { return null; } };

  let dlg = null;
  function build() {
    const st = document.createElement('style');
    st.textContent = `
#cvp{--b:var(--cvp-bg,#0d0d10);--i:var(--cvp-ink,#eeeae2);--m:var(--cvp-mute,rgba(238,234,226,.72));--l:var(--cvp-line,rgba(255,255,255,.16));--a:var(--cvp-acc,#f2c14e);--ai:var(--cvp-acc-ink,#1a1408);
  box-sizing:border-box;width:min(1100px,94vw);height:92vh;height:92dvh;max-width:none;max-height:none;padding:0;border:1px solid var(--l);border-radius:8px;background:var(--b);color:var(--i);
  font-family:var(--cvp-font,inherit);box-shadow:0 40px 120px rgba(0,0,0,.7);overflow:hidden;flex-direction:column}
#cvp[open]{display:flex;animation:cvp-in .22s ease}@keyframes cvp-in{from{opacity:0;transform:translateY(10px) scale(.98)}}
#cvp::backdrop{background:rgba(0,0,0,.62);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}
#cvp .cvp-h{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:12px 16px;border-bottom:1px solid var(--l)}
#cvp .cvp-t{font-size:16px;font-weight:600;letter-spacing:.02em}
#cvp .cvp-acts{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap}
#cvp .cvp-acts a,#cvp .cvp-acts button{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:8px 13px;border:1px solid var(--l);border-radius:6px;background:transparent;color:var(--i);
  font:inherit;font-size:14px;line-height:1;text-decoration:none;cursor:pointer;transition:border-color .15s,background .15s}
#cvp .cvp-acts a:hover,#cvp .cvp-acts button:hover{border-color:var(--a)}
#cvp .cvp-acts .cvp-pri{background:var(--a);border-color:var(--a);color:var(--ai);font-weight:600}
#cvp .cvp-acts .cvp-pri:hover{filter:brightness(1.1)}
#cvp :focus-visible{outline:2px solid var(--a);outline-offset:2px}
#cvp .cvp-pdf{flex:1;min-height:0;position:relative;background:#525659}
#cvp iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#525659}
@media (max-width:620px){#cvp{margin:0;inset:0;width:100%;height:100%;border:0;border-radius:0}#cvp .cvp-t{display:none}#cvp .cvp-acts{margin-left:0;width:100%}#cvp .cvp-acts>*{flex:1 1 auto}}
@media print{#cvp{display:none!important}}`;
    document.head.append(st);
    dlg = document.createElement('dialog');
    dlg.id = 'cvp';
    dlg.setAttribute('aria-labelledby', 'cvpT');
    dlg.innerHTML = '<div class="cvp-h"><span class="cvp-t" id="cvpT"></span><div class="cvp-acts">' +
      '<a class="cvp-tab" target="_blank" rel="noopener">Open in new tab ↗</a><a class="cvp-pri cvp-dl" download>Download</a>' +
      '<button type="button" class="cvp-x">Close ✕</button></div></div><div class="cvp-pdf"><iframe title="Resume (PDF)"></iframe></div>';
    dlg.querySelector('#cvpT').textContent = title;
    document.body.append(dlg);
    dlg.querySelector('.cvp-x').addEventListener('click', () => dlg.close());
    /* the pages behind listen for clicks, keys and wheel on the document (to cast, step or pan): keep the pane's own to itself */
    dlg.addEventListener('click', e => { e.stopPropagation(); if (e.target === dlg) dlg.close(); });
    for (const t of ['keydown', 'keyup', 'wheel']) addEventListener(t, e => { if (dlg.open) e.stopPropagation(); }, true);
  }
  function open() {
    const p = pdf();
    if (!p) return false;
    const up = parentPane();
    if (up) return up.open();
    if (!document.createElement('dialog').showModal) return false;
    if (!dlg) build();
    const f = dlg.querySelector('iframe');
    if (!f.src) {
      const name = ((CONTENT.person && CONTENT.person.name) || '').trim().replace(/\s+/g, '-');
      dlg.querySelector('.cvp-tab').href = dlg.querySelector('.cvp-dl').href = p.href;
      dlg.querySelector('.cvp-dl').setAttribute('download', (name ? name + '-' : '') + 'Resume.pdf');
      f.src = p.href + '#navpanes=0&view=FitH';   /* load the PDF on first open only */
    }
    if (!dlg.open) dlg.showModal();
    return true;
  }
  window.ResumePane = { open };
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || (dlg && dlg.contains(a)) || !isResume(a)) return;
    if (open()) e.preventDefault();
  }, true);
})();
