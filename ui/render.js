// Rendu des réponses : Markdown (marked), code coloré (highlight.js), formules
// (KaTeX), schémas (Mermaid), le tout nettoyé par DOMPurify. Bibliothèques
// embarquées dans ui/vendor : rien n'est chargé depuis Internet.
(() => {
  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const has = name => typeof window[name] !== 'undefined';

  if (has('mermaid')) {
    mermaid.initialize({startOnLoad: false, theme: 'dark', securityLevel: 'strict', fontFamily: 'Inter, system-ui, sans-serif'});
  }

  // Les formules sont mises de côté avant Markdown, qui abîmerait les _ et les \.
  function protectMath(t, store) {
    const keep = (tex, display) => { store.push({tex, display}); return '\u0000M' + (store.length - 1) + '\u0000'; };
    return t
      .replace(/\$\$([\s\S]+?)\$\$/g, (m, a) => keep(a, true))
      .replace(/\\\[([\s\S]+?)\\\]/g, (m, a) => keep(a, true))
      .replace(/\\\(([\s\S]+?)\\\)/g, (m, a) => keep(a, false))
      .replace(/(^|[^\\$\w])\$([^\s$](?:[^$\n]*[^\s$])?)\$(?![\w$])/g, (m, pre, a) => pre + keep(a, false));
  }
  function restoreMath(html, store) {
    return html.replace(/\u0000M(\d+)\u0000/g, (m, i) => {
      const f = store[+i];
      if (!f) return '';
      if (!has('katex')) return '<code>' + esc(f.tex) + '</code>';
      try { return katex.renderToString(f.tex, {displayMode: f.display, throwOnError: false, output: 'html'}); } catch (e) { return '<code>' + esc(f.tex) + '</code>'; }
    });
  }

  // Les blocs de code ne doivent pas voir leurs formules transformées.
  function splitCode(t) {
    const parts = [];
    const re = /(```[\s\S]*?(?:```|$)|`[^`\n]+`)/g;
    let last = 0, m;
    while ((m = re.exec(t))) {
      if (m.index > last) parts.push({code: false, s: t.slice(last, m.index)});
      parts.push({code: true, s: m[0]});
      last = m.index + m[0].length;
    }
    if (last < t.length) parts.push({code: false, s: t.slice(last)});
    return parts;
  }

  if (has('marked')) {
    marked.use({gfm: true, breaks: true, renderer: {
      code(tok) {
        const lang = String(tok.lang || '').trim().split(/\s+/)[0].toLowerCase();
        const text = tok.text || '';
        if (lang === 'mermaid') return '<div class="mermaid-src" data-src="' + esc(text) + '"><pre><code>' + esc(text) + '</code></pre></div>';
        let body = esc(text);
        if (has('hljs')) {
          try { body = lang && hljs.getLanguage(lang) ? hljs.highlight(text, {language: lang}).value : hljs.highlightAuto(text).value; } catch (e) {}
        }
        return '<div class="code"><div class="code-bar"><span>' + esc(lang || 'code') + '</span><button class="copy" type="button">Copier</button></div><pre><code class="hljs">' + body + '</code></pre></div>';
      },
      link(tok) {
        const href = String(tok.href || '');
        const text = this.parser.parseInline(tok.tokens);
        return /^https?:\/\//i.test(href) ? '<a href="' + esc(href) + '" class="ext">' + text + '</a>' : text;
      },
    }});
  }

  function renderMarkdown(t) {
    let think = '';
    t = String(t || '').replace(/<think>([\s\S]*?)(<\/think>|$)/, (m, a) => { think = a.trim(); return ''; });
    const store = [];
    const src = splitCode(t).map(p => p.code ? p.s : protectMath(p.s, store)).join('');
    let html = has('marked') ? marked.parse(src) : '<p>' + esc(src).replace(/\n/g, '<br>') + '</p>';
    html = restoreMath(html, store);
    if (think) html = '<details class="think"><summary>Raisonnement</summary>' + esc(think).replace(/\n/g, '<br>') + '</details>' + html;
    return has('DOMPurify') ? DOMPurify.sanitize(html, {ADD_ATTR: ['data-src', 'target'], FORBID_TAGS: ['style', 'script', 'iframe', 'form', 'input']}) : esc(html);
  }

  let seq = 0;
  async function renderDiagrams(root) {
    if (!has('mermaid')) return;
    for (const el of root.querySelectorAll('.mermaid-src:not(.done)')) {
      el.classList.add('done');
      try {
        const {svg} = await mermaid.render('mmd' + (++seq), el.dataset.src);
        el.innerHTML = has('DOMPurify') ? DOMPurify.sanitize(svg, {USE_PROFILES: {svg: true, svgFilters: true, html: true}}) : '';
        el.classList.add('mermaid');
      } catch (e) {
        el.insertAdjacentHTML('beforeend', '<div class="dim" style="font-size:12px">Schéma Mermaid illisible : ' + esc(String(e.message || e).split('\n')[0]) + '</div>');
      }
    }
  }

  window.cxRender = {markdown: renderMarkdown, diagrams: renderDiagrams};
})();
