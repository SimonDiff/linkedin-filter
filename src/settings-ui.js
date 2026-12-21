// The settings panel. The same code draws it inside LinkedIn (as a dialog,
// in a shadow root so LinkedIn's CSS can't reach it) and on the extension's
// options page.
(function (root) {
  const { CONFIG, rules: R, stats: S, store, pictures: P } = root.LF;

  // Tiny DOM builder. User text only ever goes in through text nodes.
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v; // only ever our own constant markup
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }

  const FONT = '-apple-system, system-ui, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';
  const BLUE = '#0a66c2';
  const GREEN = '#01754f';
  const PINK = '#fd2ec0';
  const CHEVRON = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4" fill="none" stroke="#666" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>')}")`;
  const CHEVRON_BLUE = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4" fill="none" stroke="#004182" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>')}")`;

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .panel { font: 14px/1.45 ${FONT}; color: rgba(0,0,0,.9); background: #fff; }
    .panel.dialog { display: flex; flex-direction: column; max-height: calc(100vh - 96px); }
    .panel.dialog .body { flex: 1; overflow: auto; overscroll-behavior: contain; }

    header { display: flex; align-items: center; gap: 12px; padding: 14px 16px 4px 24px; }
    header img { width: 36px; height: 36px; border-radius: 8px; }
    header .title { flex: 1; min-width: 0; }
    header h1 { font-size: 20px; line-height: 1.2; font-weight: 600; margin: 0; }
    .tabs { display: flex; gap: 4px; padding: 0 14px; border-bottom: 1px solid rgba(0,0,0,.08); overflow-x: auto; scrollbar-width: none; flex: none; }
    .tabs button { all: unset; cursor: pointer; padding: 12px 10px 10px; font-weight: 600; font-size: 14px; color: rgba(0,0,0,.6); border-bottom: 2px solid transparent; white-space: nowrap; }
    .tabs button:hover { color: rgba(0,0,0,.9); }
    .tabs button[aria-selected="true"] { color: #01754f; border-bottom-color: #01754f; }
    .tabs button:focus-visible { outline: 2px solid ${BLUE}; outline-offset: -2px; }
    header .status { font-size: 12px; color: rgba(0,0,0,.6); }
    header .status b { color: ${GREEN}; font-weight: 600; }
    header .status b.off { color: #b24d00; }
    .close { all: unset; cursor: pointer; width: 40px; height: 40px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: rgba(0,0,0,.6); }
    .close:hover { background: rgba(0,0,0,.08); color: rgba(0,0,0,.9); }

    .body { padding: 0 24px 8px; }
    .body.paused > section:not(.keep) { opacity: .45; }
    section { padding: 20px 0; border-bottom: 1px solid rgba(0,0,0,.08); }
    section:last-child { border-bottom: 0; }
    h2 { font-size: 16px; font-weight: 600; margin: 0 0 2px; }
    .hint { font-size: 13px; color: rgba(0,0,0,.6); margin: 0 0 12px; }
    code { font: 12px/1.3 ui-monospace, Menlo, Consolas, monospace; background: rgba(0,0,0,.05); padding: 2px 5px; border-radius: 4px; color: rgba(0,0,0,.85); }

    /* Switch, like LinkedIn's own toggles. */
    .switch { position: relative; display: inline-flex; align-items: center; gap: 8px; flex: none; cursor: pointer; }
    .switch-box { position: relative; display: inline-flex; }
    .switch-text { font-size: 14px; font-weight: 600; color: rgba(0,0,0,.75); white-space: nowrap; }
    .switch input { position: absolute; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; }
    .switch .track { width: 40px; height: 24px; border-radius: 12px; background: rgba(0,0,0,.25); transition: background .15s; position: relative; }
    .switch .track::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform .15s; }
    .switch input:checked + .track { background: ${GREEN}; }
    .switch input:checked + .track::after { transform: translateX(16px); }
    .switch input:focus-visible + .track { outline: 2px solid ${BLUE}; outline-offset: 2px; }
    .switch.small .track { width: 32px; height: 18px; border-radius: 9px; }
    .switch.small .track::after { top: 2px; left: 2px; width: 14px; height: 14px; }
    .switch.small input:checked + .track::after { transform: translateX(14px); }

    /* Segmented control. */
    .seg { display: flex; padding: 3px; border-radius: 22px; background: rgba(0,0,0,.06); gap: 2px; }
    .seg button { all: unset; flex: 1; cursor: pointer; text-align: center; padding: 8px 12px; border-radius: 19px; font-weight: 600; color: rgba(0,0,0,.6); transition: background .15s, color .15s; }
    .seg button:hover { color: rgba(0,0,0,.9); }
    .seg button[aria-pressed="true"] { background: #fff; color: ${BLUE}; box-shadow: 0 1px 3px rgba(0,0,0,.15); }
    .seg button:focus-visible { outline: 2px solid ${BLUE}; }
    .mode-preview { display: flex; gap: 16px; align-items: center; margin-top: 12px; }
    /* Animated previews: a mini feed where the middle post collapses and
       opens again (loop), or flashes twice and goes (replays on hover). */
    .anim { width: 160px; height: 96px; flex: none; border-radius: 8px; overflow: hidden; box-shadow: 0 0 0 1px rgba(0,0,0,.08);
      background: #f4f2ee; padding: 7px 14px; display: flex; flex-direction: column; gap: 5px; cursor: default; }
    .m { position: relative; flex: none; height: 24px; background: #fff; border: 1px solid #e0dfdc; border-radius: 5px; overflow: hidden; }
    .m i { position: absolute; display: block; border-radius: 2px; background: #c9c7c3; }
    .m .av { left: 5px; top: 5px; width: 10px; height: 10px; border-radius: 50%; background: #7a8cff; }
    .m .l1 { left: 19px; top: 6px; width: 40px; height: 3px; }
    .m .l2 { left: 19px; top: 12px; width: 70px; height: 3px; }
    .m .l3 { left: 5px; top: 20px; width: 110px; height: 3px; }
    .m.target { height: 28px; }
    .m .full { position: absolute; inset: 0; }
    .m .line { position: absolute; left: 0; right: 0; top: 0; height: 12px; opacity: 0; }
    .m .line svg { position: absolute; left: 4px; top: 2px; }
    .m .line .t { left: 15px; top: 4.5px; width: 50px; height: 3px; background: #8c8c8c; }
    .m .line .s { right: 5px; left: auto; top: 3.5px; width: 16px; height: 5px; border-radius: 3px; background: ${BLUE}; }
    .anim.collapse .target { animation: lf-fold 4.8s ease-in-out infinite; }
    .anim.collapse .target .full { animation: lf-fade-out 4.8s ease-in-out infinite; }
    .anim.collapse .target .line { animation: lf-fade-in 4.8s ease-in-out infinite; }
    .anim.collapse .target .line .s { animation: lf-press 4.8s ease-in-out infinite; }
    @keyframes lf-fold { 0%, 22% { height: 28px; border-color: #e0dfdc; } 32%, 78% { height: 12px; border-color: ${PINK}; } 88%, 100% { height: 28px; border-color: #e0dfdc; } }
    @keyframes lf-fade-out { 0%, 22% { opacity: 1; } 28%, 82% { opacity: 0; } 88%, 100% { opacity: 1; } }
    @keyframes lf-fade-in { 0%, 26% { opacity: 0; } 32%, 78% { opacity: 1; } 84%, 100% { opacity: 0; } }
    @keyframes lf-press { 0%, 70% { transform: none; } 74% { transform: scale(.8); } 78%, 100% { transform: none; } }
    .anim.remove.play .target { animation: lf-flash-go 2.2s ease-in-out forwards; }
    @keyframes lf-flash-go {
      0% { opacity: 1; } 12% { opacity: .2; border-color: ${PINK}; } 24% { opacity: 1; } 36% { opacity: .2; border-color: ${PINK}; } 48% { opacity: 1; height: 28px; margin-bottom: 0; }
      70% { opacity: 0; height: 28px; margin-bottom: 0; } 90%, 100% { opacity: 0; height: 0; border-width: 0; margin-bottom: -5px; }
    }
    @media (prefers-reduced-motion: reduce) { .anim * { animation: none !important; } }
    .mode-preview p { margin: 0; font-size: 13px; color: rgba(0,0,0,.7); }

    /* Add row. */
    .add { display: flex; gap: 8px; margin: 4px 0 6px; }
    input[type=text], textarea { font: inherit; min-width: 0; border: 1px solid rgba(0,0,0,.6); border-radius: 4px; padding: 0 12px; background: #fff; color: inherit; }
    input[type=text] { flex: 1; height: 36px; }
    textarea { width: 100%; padding: 8px 12px; resize: vertical; min-height: 56px; }
    input[type=text]:focus, textarea:focus, select:focus { outline: none; border-color: ${BLUE}; box-shadow: 0 0 0 1px ${BLUE}; }
    select {
      -webkit-appearance: none; appearance: none; height: 36px; font: inherit; font-size: 13px; color: rgba(0,0,0,.75);
      border: 1px solid rgba(0,0,0,.3); border-radius: 4px; padding: 0 32px 0 12px; background: #fff ${CHEVRON} no-repeat right 10px center / 14px; cursor: pointer;
    }
    .btn { all: unset; cursor: pointer; height: 32px; padding: 0 16px; border-radius: 16px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; white-space: nowrap; }
    .btn.primary { background: ${BLUE}; color: #fff; }
    .btn.primary:hover { background: #004182; }
    .btn.secondary { color: ${BLUE}; box-shadow: inset 0 0 0 1px ${BLUE}; }
    .btn.secondary:hover { background: rgba(10,102,194,.1); box-shadow: inset 0 0 0 2px #004182; color: #004182; }
    .btn.danger { color: #cc1016; }
    .btn.danger:hover { background: rgba(204,16,22,.08); }
    .btn:focus-visible, .close:focus-visible, .x:focus-visible { outline: 2px solid ${BLUE}; outline-offset: 1px; }
    .add .btn { height: 36px; border-radius: 18px; }
    /* The keyword field, with "Posts and comments" inside it as a pill. */
    select.in-field { flex: none; height: 26px; border: 0; border-radius: 13px; padding: 0 26px 0 10px; font-size: 12px; font-weight: 700; color: #004182; background: #e8f0f9 ${CHEVRON_BLUE} no-repeat right 8px center / 12px; }
    select.in-field:hover { background-color: #d6e6f6; }
    select.in-field:focus { box-shadow: 0 0 0 2px ${BLUE}; }
    /* Keyword composer: one box with the helpers on top like a formatting
       toolbar, the text in the middle, and where + Add along the bottom. */
    .composer { margin: 4px 0 6px; border: 1px solid rgba(0,0,0,.6); border-radius: 8px; background: #fff; overflow: hidden; cursor: text; }
    .composer:focus-within { border-color: ${BLUE}; box-shadow: 0 0 0 1px ${BLUE}; }
    .composer .ops { display: flex; flex-wrap: nowrap; margin: 0; border-radius: 0; box-shadow: inset 0 -1px 0 rgba(0,0,0,.12); background: #f9fafb; overflow-x: auto; scrollbar-width: none; cursor: default; }
    .composer .ops button { flex: 1 0 auto; justify-content: center; white-space: nowrap; gap: 4px; padding: 0 8px; font-size: 12.5px; }
    .composer .ops code { min-width: 16px; height: 16px; }
    .ops-end { flex: 1 0 auto; display: inline-flex; align-items: center; justify-content: center; padding: 0 8px; box-shadow: inset 1px 0 0 rgba(0,0,0,.12); }
    .ops-end .switch { gap: 6px; }
    .ops-end .switch-text { font-size: 12.5px; color: rgba(0,0,0,.7); white-space: nowrap; }
    .composer-line { display: flex; align-items: center; gap: 8px; padding-right: 8px; }
    .composer input[type=text] { flex: 1; min-width: 0; box-sizing: border-box; height: 44px; border: 0; border-radius: 0; padding: 0 12px; background: transparent; }
    .composer input[type=text]:focus { box-shadow: none; }
    .composer-foot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 0 8px 8px 8px; }
    .composer-foot .btn { height: 30px; border-radius: 15px; padding: 0 16px; }
    .chip.cs { font-weight: 700; color: #004182; background: #e8f0f9; }
    .msg { font-size: 12px; margin: 0 0 8px; color: rgba(0,0,0,.6); }
    .msg.err { color: #cc1016; }
    .msg.ok { color: ${GREEN}; }
    .preview { min-height: 16px; }

    /* Rule lists. */
    ul { list-style: none; margin: 0; padding: 0; }
    .rules { border: 1px solid rgba(0,0,0,.08); border-radius: 8px; overflow: hidden; }
    li.rule { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 12px; }
    li.rule + li.rule { border-top: 1px solid rgba(0,0,0,.06); }
    li.rule:hover { background: rgba(0,0,0,.025); }
    li.rule.focus { animation: lf-focus 2.4s ease-out; }
    @keyframes lf-focus { 0%, 40% { background: #ffe3f6; } 100% { background: transparent; } }
    li.rule .v { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    li.rule .v code { font-size: 13px; background: none; padding: 0; }
    li.rule.off .v { color: rgba(0,0,0,.4); text-decoration: line-through; }
    li.rule .bad { color: #cc1016; font-size: 12px; display: block; }
    li.rule .who { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: #e8f0f9; color: ${BLUE}; flex: none; }
    li.rule .who.page { border-radius: 6px; background: #fdeee0; color: #b24d00; }
    li.rule .kind { display: block; font-size: 12px; color: rgba(0,0,0,.55); }
    .chip { font-size: 12px; color: rgba(0,0,0,.6); background: rgba(0,0,0,.06); border-radius: 10px; padding: 1px 8px; white-space: nowrap; }
    .n { font-size: 12px; color: rgba(0,0,0,.55); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .x { all: unset; cursor: pointer; width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: rgba(0,0,0,.5); flex: none; }
    .x:hover { background: rgba(0,0,0,.08); color: rgba(0,0,0,.9); }
    .empty { font-size: 13px; color: rgba(0,0,0,.5); padding: 12px; text-align: center; border: 1px dashed rgba(0,0,0,.15); border-radius: 8px; margin: 0; }

    /* "How rules work". */
    details.how { margin-top: 12px; border-radius: 8px; background: #f8fafd; box-shadow: inset 0 0 0 1px #dde7f3; }
    details.how > summary { cursor: pointer; list-style: none; padding: 10px 14px; font-weight: 600; color: ${BLUE}; display: flex; align-items: center; gap: 8px; }
    details.how > summary::-webkit-details-marker { display: none; }
    details.how > summary::before { content: "›"; display: inline-block; font-size: 18px; line-height: 1; transition: transform .15s; }
    details.how[open] > summary::before { transform: rotate(90deg); }
    .how-body { padding: 0 14px 14px; }
    .how-body > p { margin: 0 0 12px; font-size: 13px; color: rgba(0,0,0,.75); }
    .ex { background: #fff; border-radius: 8px; box-shadow: 0 0 0 1px rgba(0,0,0,.08); padding: 10px 12px; margin-bottom: 8px; }
    .ex-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; }
    .ex-head code { flex: none; font-size: 13px; background: #e8f0f9; color: #004182; font-weight: 600; }
    .ex-head span { flex: 1; min-width: 0; font-size: 13px; color: rgba(0,0,0,.7); }
    .sample .txt b { font-weight: 700; color: rgba(0,0,0,.9); }
    .sample.hidden .txt b { color: rgba(0,0,0,.55); }
    /* Operator buttons under a rule field. */
    .ops { display: inline-flex; flex-wrap: wrap; margin: 0 0 8px; border-radius: 8px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.25); background: #fff; overflow: hidden; }
    .ops button { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; height: 32px; padding: 0 9px 0 5px;
      font-size: 13px; font-weight: 600; color: rgba(0,0,0,.7); }
    .ops button + button { box-shadow: inset 1px 0 0 rgba(0,0,0,.12); }
    .ops button:hover { background: #eef3f8; color: ${BLUE}; }
    .ops button:focus-visible { outline: 2px solid ${BLUE}; outline-offset: -2px; }
    .ops code { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: #e8f0f9; color: #004182; font-weight: 700; }
    /* Plain switch rows. */
    .rows { border: 1px solid rgba(0,0,0,.08); border-radius: 8px; overflow: hidden; }
    .rows + .rows { margin-top: 10px; }
    .lang:hover { box-shadow: inset 0 0 0 1px rgba(0,0,0,.6); color: rgba(0,0,0,.9); }
    .lang:focus-visible { outline: 2px solid ${BLUE}; }
    .sub-hint { margin: 12px 0 0; color: rgba(0,0,0,.6); font-size: 14px; }
    .rowopt { display: flex; align-items: center; gap: 12px; padding: 10px 12px; cursor: pointer; }
    .rowopt + .rowopt { border-top: 1px solid rgba(0,0,0,.06); }
    .rowopt:hover { background: rgba(0,0,0,.025); }
    .rowopt div { flex: 1; min-width: 0; }
    .rowopt b { display: block; font-weight: 600; }
    .rowopt span.sub { display: block; font-size: 12px; color: rgba(0,0,0,.6); }
    .rowopt > label { display: flex; align-items: center; gap: 12px; flex: 1; min-width: 0; cursor: pointer; }
    .rowopt .verdict { visibility: hidden; }
    .row-pic { flex: none; display: inline-flex; align-items: center; gap: 6px; }
    .row-pic .arrow { color: rgba(0,0,0,.4); }
    .row-pic .stack { display: inline-flex; flex-direction: column; align-items: center; gap: 2px; }
    .row-pic .stack .arrow { line-height: 1; font-size: 12px; }
    .who-sample { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 6px; background: #f4f2ee; font-size: 13px; font-weight: 600; color: rgba(0,0,0,.85); white-space: nowrap; }
    .who-sample i { font-style: normal; font-weight: 400; color: rgba(0,0,0,.55); }
    .who-sample svg { display: block; }
    .cr { display: inline-block; vertical-align: -5px; margin: 0 2px; }
    .cr svg { display: block; }
    .rowopt.on .verdict { visibility: visible; }
    /* Our own checkbox and radio: a box with a tick, a ring with a dot. */
    .check, .radio { position: relative; display: inline-flex; flex: none; }
    .check input, .radio input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
    .check .box { width: 20px; height: 20px; box-sizing: border-box; border-radius: 5px; border: 2px solid rgba(0,0,0,.45); background: #fff; display: inline-flex; align-items: center; justify-content: center; transition: background .12s, border-color .12s; }
    .check .box svg { width: 14px; height: 14px; opacity: 0; transition: opacity .12s; }
    .check input:checked + .box { background: ${BLUE}; border-color: ${BLUE}; }
    .check input:checked + .box svg { opacity: 1; }
    .radio .dot { width: 20px; height: 20px; box-sizing: border-box; border-radius: 50%; border: 2px solid rgba(0,0,0,.45); background: #fff; transition: border-color .12s, box-shadow .12s; }
    .radio input:checked + .dot { border-color: ${BLUE}; box-shadow: inset 0 0 0 4px #fff, inset 0 0 0 10px ${BLUE}; }
    .rowopt:hover .box, .rowopt:hover .dot, .opt:hover .box { border-color: rgba(0,0,0,.75); }
    .rowopt:hover input:checked + .box, .opt:hover input:checked + .box { border-color: ${BLUE}; }
    .check input:focus-visible + .box, .radio input:focus-visible + .dot { outline: 2px solid ${BLUE}; outline-offset: 2px; }
    .rowopt .title-line { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
    .rowopt .title-line b { display: inline; }
    .stepper { display: inline-flex; align-items: center; gap: 8px; font-weight: 400; color: rgba(0,0,0,.75); }
    .stepper .num { display: inline-flex; align-items: stretch; height: 28px; border: 1px solid rgba(0,0,0,.6); border-radius: 4px; overflow: hidden; background: #fff; }
    .stepper .num:focus-within { border-color: ${BLUE}; box-shadow: 0 0 0 1px ${BLUE}; }
    .stepper button { all: unset; cursor: pointer; width: 28px; display: inline-flex; align-items: center; justify-content: center; font-size: 16px; font-weight: 600; color: rgba(0,0,0,.75); }
    .stepper button:hover { background: #eef3f8; }
    .stepper button:focus-visible { outline: 2px solid ${BLUE}; outline-offset: -2px; }
    .stepper button:disabled { color: rgba(0,0,0,.25); cursor: default; background: none; }
    .stepper input[type=text] { flex: none; height: 100%; box-sizing: border-box; border-radius: 0; line-height: normal; width: 36px; border: 0; border-left: 1px solid rgba(0,0,0,.15); border-right: 1px solid rgba(0,0,0,.15); padding: 0; font: inherit; text-align: center; outline: none; }
    .stepper input[type=text]:focus { box-shadow: none; }
    .samples { display: grid; gap: 6px; }
    .sample { display: flex; align-items: center; gap: 8px; font-size: 13px; padding: 6px 8px; border-radius: 6px; background: rgba(0,0,0,.03); }
    .sample .txt { flex: 1; min-width: 0; }
    .sample.hidden .txt { color: rgba(0,0,0,.45); text-decoration: line-through; text-decoration-color: rgba(0,0,0,.3); }
    .verdict { flex: none; font-size: 11px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; border-radius: 10px; padding: 2px 8px; }
    .verdict.hide { background: #ffe3f6; color: #b0007f; }
    .verdict.show { background: #e3f3eb; color: ${GREEN}; }
    .try { background: #fff; border-radius: 8px; box-shadow: 0 0 0 1px rgba(0,0,0,.08); padding: 12px; }
    .try h3 { font-size: 14px; margin: 0 0 8px; }
    .try .add { margin: 0 0 8px; }
    .try .out { margin-top: 8px; display: flex; align-items: center; gap: 8px; font-size: 13px; color: rgba(0,0,0,.7); }

    /* People: how to get an address. */
    .steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 0 0 12px; }
    .step { display: flex; gap: 8px; align-items: flex-start; font-size: 12px; color: rgba(0,0,0,.7); background: rgba(0,0,0,.03); border-radius: 8px; padding: 8px 10px; }
    .step b { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 20px; height: 20px; border-radius: 50%; background: ${BLUE}; color: #fff; font-size: 12px; }

    /* Option cards with a picture. */
    .cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .opt { position: relative; display: flex; flex-direction: column; border-radius: 10px; overflow: hidden; box-shadow: 0 0 0 1px rgba(0,0,0,.1); cursor: pointer; background: #fff; transition: box-shadow .15s; }
    .opt:hover { box-shadow: 0 0 0 1px rgba(0,0,0,.25), 0 2px 6px rgba(0,0,0,.08); }
    .opt.on { box-shadow: 0 0 0 2px ${BLUE}; }
    .opt .pic { position: relative; }
    .opt .pic svg { display: block; width: 100%; height: auto; transition: opacity .2s, filter .2s; }
    .opt .tag { position: absolute; top: 8px; left: 8px; display: none; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; color: #b0007f; background: #ffe3f6; border-radius: 10px; padding: 2px 8px; text-transform: uppercase; letter-spacing: .02em; }
    .opt.on .tag { display: inline-flex; }
    .opt .meta { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px 12px; }
    .opt .meta div { flex: 1; min-width: 0; }
    .opt .meta b { display: block; font-weight: 600; font-size: 14px; }
    .opt .meta span { display: block; font-size: 12px; color: rgba(0,0,0,.6); }

    /* Stats. */
    .stats-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 12px 0; }
    .tile { border-radius: 10px; padding: 12px; background: linear-gradient(135deg, #f3f6fb, #eaf1f9); }
    .tile:first-child { background: linear-gradient(135deg, #fff0fa, #ffe3f6); }
    .tile b { display: block; font-size: 26px; line-height: 1.1; font-weight: 700; font-variant-numeric: tabular-nums; }
    .tile span { font-size: 12px; color: rgba(0,0,0,.6); }
    .chart { display: flex; align-items: flex-end; gap: 4px; height: 72px; margin: 4px 0; border-bottom: 1px solid rgba(0,0,0,.1); }
    .chart div { flex: 1; background: linear-gradient(${BLUE}, #378fe9); border-radius: 3px 3px 0 0; min-height: 2px; }
    .chart div.zero { background: rgba(0,0,0,.08); }
    .chart div.today { background: linear-gradient(${PINK}, #ff7ad9); }
    .axis { display: flex; justify-content: space-between; font-size: 11px; color: rgba(0,0,0,.5); }
    .kinds { display: flex; gap: 16px; margin: 12px 0 4px; font-size: 13px; color: rgba(0,0,0,.7); }
    .kinds b { font-variant-numeric: tabular-nums; }
    .top { margin-top: 12px; font-size: 13px; }
    .top li { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; padding: 4px 0; }
    .top .meter { grid-column: 1 / -1; height: 4px; border-radius: 2px; background: rgba(0,0,0,.06); overflow: hidden; }
    .top .meter i { display: block; height: 100%; background: ${BLUE}; border-radius: 2px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }

    footer { font-size: 12px; color: rgba(0,0,0,.6); padding: 12px 24px 16px; border-top: 1px solid rgba(0,0,0,.08); }
    footer a { color: ${BLUE}; font-weight: 600; text-decoration: none; }
    footer a:hover { text-decoration: underline; }
  `;

  const SCOPES = [['all', 'Posts and comments'], ['posts', 'Posts only'], ['comments', 'Comments only']];
  const scopeLabel = (s) => (SCOPES.find(([k]) => k === s) || SCOPES[0])[1];
  // For people and pages: what they wrote, what mentions them, or both.
  const MATCHES = [['by', 'Content by them', 'Content by them'], ['mentions', 'Mentions of them', 'Mentions of them'], ['both', 'Content by and mentions of them', 'Content by and mentions of them']];
  const matchLabel = (m) => (MATCHES.find(([k]) => k === m) || MATCHES[0])[2];

  // Languages Chrome's detector knows well, most used on LinkedIn first.
  const LANGUAGES = ['en', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'pl', 'tr', 'ru', 'uk', 'ar', 'hi', 'zh', 'ja', 'ko', 'id', 'sv', 'da', 'no', 'fi', 'cs', 'ro', 'el', 'hu', 'he', 'vi', 'th'];
  // Small look-alikes of the badges, next to a sample name, for reference.
  const BADGE_ICON = {
    premium: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect width="16" height="16" rx="3" fill="#c37d16"/><path d="M4 6.5h1.6V12H4zM4.8 3.6a.9.9 0 110 1.8.9.9 0 010-1.8zM7 6.5h1.5v.8c.3-.5.9-.9 1.7-.9 1.5 0 1.8 1 1.8 2.3V12h-1.6V9c0-.7 0-1.3-.8-1.3s-1 .6-1 1.3v3H7z" fill="#fff"/></svg>',
    creator: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#56687a"/><path d="M5 11l.6-2.4 4.6-4.6 1.8 1.8-4.6 4.6z" fill="#fff"/></svg>',
    influencer: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#0a66c2"/><path d="M4.4 6.6h1.5V11.6H4.4zM5.15 4a.85.85 0 110 1.7.85.85 0 010-1.7zM7.2 6.6h1.4v.7c.3-.5.8-.8 1.6-.8 1.4 0 1.7.9 1.7 2.1v3H10.4V9c0-.6 0-1.2-.8-1.2s-.9.6-.9 1.2v2.6H7.2z" fill="#fff"/></svg>',
  };
  // The Content Credentials "cr" pin, as LinkedIn shows it on AI images.
  const CR_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" role="img" aria-label="Content Credentials"><path d="M2 12C2 6.477 6.477 2 12 2s10 4.477 10 10v10H12C6.477 22 2 17.523 2 12Z" fill="#fff"/><path fill-rule="evenodd" clip-rule="evenodd" d="M20.267 12v8.267H12A8.267 8.267 0 1 1 20.267 12ZM2 12C2 6.477 6.477 2 12 2s10 4.477 10 10v10H12C6.477 22 2 17.523 2 12Zm3.975.396c0 2.063 1.386 3.802 3.604 3.802 1.824 0 3.053-1.201 3.35-2.77h-1.795c-.226.72-.806 1.159-1.555 1.159-1.116 0-1.851-.877-1.851-2.191 0-1.314.735-2.19 1.851-2.19.721 0 1.287.41 1.527 1.088h1.809c-.325-1.527-1.54-2.7-3.336-2.7-2.218 0-3.604 1.739-3.604 3.802Zm9.365-3.604h-1.696V16h1.767v-3.76c0-.706.197-1.172.537-1.455.296-.269.692-.41 1.328-.41h.452V8.707h-.438c-.933 0-1.554.34-1.95.862v-.777Z" fill="#222"/></svg>';
  const sampleName = (badge) => `<span class="who-sample">Simon Diff ${badge ? BADGE_ICON[badge] : ''}<i>· 2nd</i></span>`;

  const BADGE_OPTIONS = [
    ['premium', 'Premium members', 'The gold Premium badge.'],
    ['creator', 'Creators', 'People with the Creator badge.'],
    ['influencer', 'Influencers', 'LinkedIn Influencers and Top Voices.'],
  ];

  // Settings tabs: what gets hidden by its words, by who wrote it, by its
  // pictures, LinkedIn's own ads and boxes, the numbers, and how it all works.
  const TABS = [['content', 'Content'], ['people', 'People'], ['media', 'Media'], ['ads', 'Ads'], ['general', 'General']];

  const PANEL_OPTIONS = [
    ['games', 'Puzzle games', 'The games box in the right column.'],
    ['railAds', 'Ad boxes', 'Ads in the right column.'],
    ['promoted', 'Promoted posts', 'Ads in the feed, marked “Promoted”.'],
    ['offers', 'LinkedIn’s own offers', 'Cards like “Free LinkedIn Ads consultation” or “Try Premium”.'],
    ['suggested', 'Suggested posts', 'Posts from outside your network.'],
    ['follow', 'Add to your feed', 'Who-to-follow suggestions.'],
    ['news', 'LinkedIn News', 'The news box in the right column.'],
  ];

  // Worked examples. Each sample's verdict is computed with the real rule
  // engine when the panel is drawn, so the examples can't lie.
  const EXAMPLES = [
    { rule: 'crypto', says: 'the whole word, with or without #',
      samples: ['Is crypto dead?', 'Top 5 #Crypto tips', 'Cryptography 101 for engineers'] },
    { rule: '"open to work"', says: 'exact phrase',
      samples: ['I’m open to work!', 'Our office is open, come to work with us'] },
    { rule: 'crypto*', says: 'words starting with crypto',
      samples: ['Cryptocurrency explained', 'Cryptography 101 for engineers'] },
    { rule: 'ai + hiring', says: 'both words (and)',
      samples: ['We’re hiring AI engineers', 'We’re hiring designers', 'AI will replace us all'] },
    { rule: 'ai|ml + hiring', says: 'ai or ml, plus hiring (or)',
      samples: ['Hiring ML researchers', 'Hiring AI folks', 'ML is overrated'] },
    { rule: 'hiring + -remote', says: 'hiring, unless it says remote (not)',
      samples: ['Hiring in Milan, on site', 'Hiring, fully remote'] },
  ];

  // Buttons that write the rule syntax for you.
  const OPS = [
    ['exact', '" "', 'Exact phrase'],
    ['prefix', '*', 'Starts with'],
    ['and', '+', 'And'],
    ['or', '|', 'Or'],
    ['not', '-', 'Not'],
  ];

  // Applies an operator to a rule field: to the selected text, or to the word
  // or phrase the cursor is in.
  function applyOp(input, op) {
    const v = input.value;
    let a = input.selectionStart ?? v.length;
    let b = input.selectionEnd ?? v.length;
    if (a === b) {
      // The term around the cursor: between the nearest + or | on each side.
      const left = Math.max(v.lastIndexOf('+', a - 1), v.lastIndexOf('|', a - 1)) + 1;
      const rightCut = [v.indexOf('+', a), v.indexOf('|', a)].filter((i) => i >= 0);
      const right = rightCut.length ? Math.min(...rightCut) : v.length;
      a = left; b = right;
      while (a < b && v[a] === ' ') a++;
      while (b > a && v[b - 1] === ' ') b--;
    }
    const term = v.slice(a, b);
    let out = v;
    let caret = b;
    if (op === 'exact') {
      const bare = term.replace(/^-?/, '');
      const neg = term.startsWith('-') ? '-' : '';
      const q = bare.startsWith('"') && bare.endsWith('"') && bare.length > 1 ? bare.slice(1, -1) : `"${bare}"`;
      out = v.slice(0, a) + neg + q + v.slice(b);
      caret = a + neg.length + q.length;
    } else if (op === 'prefix') {
      const t = term.endsWith('*') ? term.slice(0, -1) : `${term}*`;
      out = v.slice(0, a) + t + v.slice(b);
      caret = a + t.length;
    } else {
      const add = { and: ' + ', or: '|', not: ' + -' }[op];
      const end = v.replace(/\s+$/, '').length;
      out = (v.trim() ? v.slice(0, end) : '') + (v.trim() ? add : op === 'not' ? '-' : '');
      caret = out.length;
    }
    input.value = out;
    input.focus();
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new Event('input'));
  }

  // The helper buttons, in one toolbar; `end` (optional) sits at its right end.
  function opButtons(input, end) {
    return h('div', { class: 'ops', role: 'toolbar', 'aria-label': 'Rule helpers' }, OPS.map(([id, sym, label]) =>
      h('button', { type: 'button', title: label, onmousedown: (e) => e.preventDefault(), onclick: () => applyOp(input, id) }, h('code', {}, sym), label)),
      end ? h('span', { class: 'ops-end' }, end) : null);
  }

  function download(name, data) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // `text`, when given, is shown next to the switch (and is then its label).
  function toggle(checked, onchange, label, small, text) {
    return h('label', { class: `switch${small ? ' small' : ''}${text ? ' labelled' : ''}`, title: label, onclick: (e) => e.stopPropagation() },
      text ? h('span', { class: 'switch-text' }, text) : null,
      h('span', { class: 'switch-box' },
        h('input', { type: 'checkbox', role: 'switch', checked, 'aria-label': text || label, onchange: (e) => onchange(e.target.checked) }),
        h('span', { class: 'track' })));
  }

  const ICON_PERSON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4.5-7 8-7s7 2 8 7z"/></svg>';
  const ICON_PAGE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4 21V7h9v4h7v10zM7 10v2h3v-2zm0 4v2h3v-2zm6 0v2h3v-2z"/></svg>';
  const pageKind = (key) => ({ in: 'Person', company: 'Company page', showcase: 'Showcase page', school: 'School page' })[key.split('/')[0]] || 'Page';
  const slug = (key) => key.split('/').slice(1).join('/');

  // Draws the panel into `mount` (an element or shadow root).
  // opts.onClose: shows a close button that calls it.
  function render(mount, opts = {}) {
    let settings = null;
    let stats = null;
    let message = null;
    let syncOn = true;
    let tab = opts.tab || 'content';
    let focusRule = opts.focusRule || null; // highlighted once, when opened from a profile's banner
    let syncNote = null;
    let caseNext = false; // the "Case sensitive" switch under the keyword field
    let howOpen = null; // keeps the "how rules work" box open or shut across redraws
    const panel = h('div', { class: `panel${opts.onClose ? ' dialog' : ''}` });
    mount.append(h('style', {}, CSS), panel);

    const save = (fn) => {
      fn(settings);
      draw();
      store.save(settings).catch((e) => { message = { err: true, text: `Couldn't save: ${e.message}` }; draw(); });
    };

    function ruleList(listKey, kind) {
      const list = settings[listKey];
      const statRules = (stats && stats.rules) || {};
      if (!list.length) return h('p', { class: 'empty' }, kind === 'keyword' ? 'No keywords yet. Add one above.' : 'No people or pages yet. Paste an address above.');
      return h('ul', { class: 'rules' }, list.map((r) => {
        const parsed = kind === 'keyword' ? R.parseKeyword(r.value, { caseSensitive: r.caseSensitive }) : R.parseProfile(r.value);
        const n = statRules[r.id] ? statRules[r.id].n : 0;
        const isPage = parsed.key && !parsed.key.startsWith('in/');
        const label = kind === 'profile' && parsed.key
          ? [h('span', {}, slug(parsed.key)), h('span', { class: 'kind' }, pageKind(parsed.key))]
          : [h('code', {}, r.value)];
        return h('li', { class: `rule${r.enabled === false ? ' off' : ''}${r.id === focusRule ? ' focus' : ''}`, 'data-rule-id': r.id },
          kind === 'profile' ? h('span', { class: `who${isPage ? ' page' : ''}`, html: isPage ? ICON_PAGE : ICON_PERSON }) : null,
          h('span', { class: 'v', title: r.value }, label, parsed.ok ? null : h('span', { class: 'bad' }, parsed.error)),
          h('span', { class: 'chip' }, kind === 'profile'
            ? [matchLabel(r.match), r.scope && r.scope !== 'all' ? ` · ${scopeLabel(r.scope).toLowerCase()}` : '']
            : scopeLabel(r.scope)),
          r.caseSensitive ? h('span', { class: 'chip cs', title: 'Case sensitive' }, 'Aa') : null,
          settings.trackStats ? h('span', { class: 'n', title: 'Items hidden by this rule' }, `${n} hidden`) : null,
          toggle(r.enabled !== false, (on) => save((s) => { s[listKey].find((x) => x.id === r.id).enabled = on; }), `Turn ${r.value} on or off`, true),
          h('button', {
            class: 'x', type: 'button', title: 'Remove', 'aria-label': `Remove ${r.value}`,
            onclick: () => save((s) => { s[listKey] = s[listKey].filter((x) => x.id !== r.id); }),
          }, '✕'),
        );
      }));
    }

    function adder(listKey, kind, placeholder) {
      const input = h('input', { type: 'text', placeholder, 'aria-label': placeholder, spellcheck: 'false' });
      const scope = kind === 'profile'
        ? h('select', { 'aria-label': 'What to hide' }, MATCHES.map(([k, l]) => h('option', { value: k }, l)))
        : h('select', { class: 'in-field', 'aria-label': 'Where' }, SCOPES.map(([k, l]) => h('option', { value: k }, l)));
      const note = h('div', { class: 'msg preview' });
      // Live check while typing: what it will hide, or what's wrong.
      const check = (strict) => {
        const value = input.value.trim();
        note.className = 'msg preview';
        note.textContent = '';
        if (!value) return null;
        const parsed = kind === 'keyword' ? R.parseKeyword(value) : R.parseProfile(value);
        if (!parsed.ok) {
          // Don't shout while someone is still typing an address.
          if (strict || kind === 'keyword') { note.classList.add('err'); note.textContent = parsed.error; }
          return null;
        }
        if (parsed.key) { note.classList.add('ok'); note.textContent = `✓ ${pageKind(parsed.key)}: ${slug(parsed.key)}`; }
        return parsed;
      };
      const add = () => {
        if (!input.value.trim()) { input.focus(); return; }
        if (!check(true)) return;
        const value = input.value.trim();
        const rule = kind === 'profile'
          ? { id: store.newId(), value, scope: 'all', match: scope.value, enabled: true }
          : { id: store.newId(), value, scope: scope.value, enabled: true, ...(caseNext ? { caseSensitive: true } : {}) };
        save((s) => { s[listKey] = [...s[listKey], rule]; });
      };
      input.addEventListener('input', () => check(false));
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      if (kind !== 'keyword') return [h('div', { class: 'add' }, input, scope, h('button', { class: 'btn primary', type: 'button', onclick: add }, 'Add')), note];
      // Keywords: one box, like a small editor. Helpers and "Case sensitive"
      // on top, the text with where it applies on its right, then Add.
      const box = h('div', { class: 'composer' },
        opButtons(input, toggle(caseNext, (on) => { caseNext = on; }, 'Match upper and lower case exactly', true, 'Case sensitive')),
        h('div', { class: 'composer-line' }, input, scope),
        h('div', { class: 'composer-foot' }, h('button', { class: 'btn primary', type: 'button', onclick: add }, 'Add')));
      box.addEventListener('mousedown', (e) => { if (e.target === box || e.target.classList.contains('composer-foot') || e.target.classList.contains('composer-line')) { e.preventDefault(); input.focus(); } });
      return [box, note];
    }

    function howRulesWork() {
      const verdict = (hide) => h('span', { class: `verdict ${hide ? 'hide' : 'show'}` }, hide ? 'Hidden' : 'Shown');
      const ruleIn = h('input', { type: 'text', value: 'ai + hiring', 'aria-label': 'Rule to try', spellcheck: 'false' });
      const textIn = h('textarea', { 'aria-label': 'Text of a post to try it on' }, 'Exciting news: we’re hiring AI engineers in Milan! #AI #hiring');
      const out = h('div', { class: 'out' });
      const run = () => {
        const p = R.parseKeyword(ruleIn.value);
        const hide = p.ok && p.test(textIn.value);
        out.replaceChildren(...(p.ok
          ? [verdict(hide), hide ? 'This post would be hidden.' : 'This post would stay.']
          : [h('span', { class: 'msg err', style: 'margin:0' }, p.error)]));
      };
      ruleIn.addEventListener('input', run);
      textIn.addEventListener('input', run);
      run();
      const d = h('details', { class: 'how', open: !!howOpen },
        h('summary', {}, 'How keyword rules work, with examples'),
        h('div', { class: 'how-body' },
          h('p', {}, 'Anything that matches any rule is hidden. Case, accents and 𝗳𝗮𝗻𝗰𝘆 letters don’t matter. Comments are checked apart from their post.'),
          EXAMPLES.map((ex) => {
            const p = R.parseKeyword(ex.rule);
            return h('div', { class: 'ex' },
              h('div', { class: 'ex-head' }, h('code', {}, ex.rule), h('span', {}, ex.says)),
              h('div', { class: 'samples' }, ex.samples.map((t) => {
                const hide = p.test(t);
                const parts = R.highlightParts(ex.rule, t).map((x) => (x.hit ? h('b', {}, x.text) : x.text));
                return h('div', { class: `sample${hide ? ' hidden' : ''}` }, h('span', { class: 'txt' }, parts), verdict(hide));
              })));
          }),
          h('p', { style: 'margin:12px 0' }, 'Need something else? A ', h('code', {}, '/regular expression/'), ' works too.'),
          h('div', { class: 'try' }, h('h3', {}, 'Try a rule'), h('div', { class: 'add' }, ruleIn), opButtons(ruleIn), textIn, out)));
      d.addEventListener('toggle', () => { howOpen = d.open; });
      return d;
    }

    function modePreview(mode) {
      const post = () => h('div', { class: 'm' }, h('i', { class: 'av' }), h('i', { class: 'l1' }), h('i', { class: 'l2' }));
      const target = h('div', { class: 'm target' },
        h('div', { class: 'full' }, h('i', { class: 'av' }), h('i', { class: 'l1' }), h('i', { class: 'l2' }), h('i', { class: 'l3' })),
        h('div', { class: 'line' },
          h('span', { html: '<svg viewBox="0 0 24 24" width="8" height="8" fill="none" stroke="#8c8c8c" stroke-width="2.4" stroke-linejoin="round"><path d="M3.5 5h17l-6.5 7.5V19l-4 1.5v-8z"/></svg>' }),
          h('i', { class: 't' }), h('i', { class: 's' })));
      const el = h('div', { class: `anim ${mode === 'remove' ? 'remove play' : 'collapse'}`, 'aria-hidden': 'true' }, post(), target, post());
      if (mode === 'remove') {
        // Plays once; hover to see it again.
        el.addEventListener('mouseenter', () => { el.classList.remove('play'); void el.offsetWidth; el.classList.add('play'); });
      }
      return el;
    }

    function switchRow(title, sub, checked, onchange) {
      return h('label', { class: 'rowopt' },
        h('div', {}, h('b', {}, title), sub ? h('span', { class: 'sub' }, sub) : null),
        h('span', { class: 'switch small' },
          h('input', { type: 'checkbox', role: 'switch', checked, 'aria-label': title, onchange: (e) => onchange(e.target.checked) }),
          h('span', { class: 'track' })));
    }

    const TICK = '<svg viewBox="0 0 16 16" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';
    const checkbox = (checked, label, onchange) => h('span', { class: 'check' },
      h('input', { type: 'checkbox', checked, 'aria-label': label, onchange: (e) => onchange(e.target.checked) }),
      h('span', { class: 'box', html: TICK }));

    // A "hide this" choice: checkbox on the left, the same Hidden tag as in
    // the keyword examples on the right once it's ticked.
    function checkRow(title, sub, checked, onchange, pic) {
      return h('label', { class: `rowopt${checked ? ' on' : ''}` },
        checkbox(checked, title, onchange),
        h('div', {}, h('b', {}, title), sub ? h('span', { class: 'sub' }, sub) : null),
        pic ? h('span', { class: 'row-pic', html: pic }) : null,
        h('span', { class: 'verdict hide' }, 'Hidden'));
    }

    // One of several: radio rows. `extra` (optional, per option) sits after
    // the label, outside it, so typing in it doesn't re-pick the option.
    function radioRows(name, options, value, onpick) {
      return h('div', { class: 'rows', role: 'radiogroup', 'aria-label': name }, options.map(([v, title, sub, extra]) =>
        h('div', { class: `rowopt${value === v ? ' on' : ''}${extra ? ' has-extra' : ''}` },
          h('label', {},
            h('span', { class: 'radio' },
              h('input', { type: 'radio', name, value: v, checked: value === v, onchange: () => onpick(v) }),
              h('span', { class: 'dot' })),
            h('div', {}, extra ? h('span', { class: 'title-line' }, h('b', {}, title), extra) : h('b', {}, title), sub ? h('span', { class: 'sub' }, sub) : null)))));
    }

    function optionCard(title, sub, pic, checked, onchange) {
      return h('label', { class: `opt${checked ? ' on' : ''}` },
        h('div', { class: 'pic' }, h('span', { html: pic }), h('span', { class: 'tag' }, 'Hidden')),
        h('div', { class: 'meta' },
          checkbox(checked, title, onchange),
          h('div', {}, h('b', {}, title), h('span', {}, sub))));
    }


    function languageSection() {
      const L = settings.language;
      const uiLang = R.baseLang(navigator.language);
      const name = (c) => R.languageName(c, 'en');
      const left = [...new Set([uiLang, ...LANGUAGES])].filter((c) => LANGUAGES.includes(c) && !L.langs.includes(c))
        .sort((a, b) => (a === uiLang ? -1 : b === uiLang ? 1 : name(a).localeCompare(name(b))));
      const pick = h('select', { 'aria-label': 'Language' }, left.map((c) => h('option', { value: c }, name(c))));
      const add = () => pick.value && save((s) => { s.language.langs = [...s.language.langs, pick.value]; });
      return h('section', {},
        h('h2', {}, 'Languages'),
        h('p', { class: 'hint' }, 'Chrome tells which language a post is in, right on your computer. Very short posts are left alone.'),
        radioRows('Languages', [
          ['off', 'Off', 'All languages are shown.'],
          ['only', 'Show only these languages', 'Everything else is hidden.'],
          ['hide', 'Hide these languages', 'Everything else is shown.'],
        ], L.mode, (k) => save((s) => {
          s.language.mode = k;
          if (k !== 'off' && !s.language.langs.length && k === 'only') s.language.langs = [uiLang];
        })),
        L.mode === 'off' ? null : [
          h('div', { class: 'add', style: 'margin-top:12px' }, pick, h('button', { class: 'btn primary', type: 'button', onclick: add, disabled: !left.length }, 'Add')),
          L.langs.length
            ? h('ul', { class: 'rules' }, L.langs.map((c) => h('li', { class: 'rule' },
              h('span', { class: 'v' }, name(c)),
              L.mode === 'hide' ? h('span', { class: 'verdict hide' }, 'Hidden') : h('span', { class: 'verdict show' }, 'Shown'),
              h('button', {
                class: 'x', type: 'button', title: 'Remove', 'aria-label': `Remove ${name(c)}`,
                onclick: () => save((s) => { s.language.langs = s.language.langs.filter((x) => x !== c); }),
              }, '✕'))))
            : h('p', { class: 'empty' }, 'No languages yet. Add one above.'),
        ]);
    }

    function badgeSection() {
      const b = settings.badges;
      return h('section', {},
        h('h2', {}, 'Badges'),
        h('p', { class: 'hint' }, 'Hide posts and comments by people with these badges.'),
        h('div', { class: 'rows' }, BADGE_OPTIONS.map(([id, title, sub]) =>
          checkRow(title, sub, !!b[id], (on) => save((s) => { s.badges[id] = on; }), sampleName(id)))),
        h('div', { class: 'rows' },
          checkRow('The badges themselves', 'Keep the posts, just take the badges off the names.', !!b.icons, (on) => save((s) => { s.badges.icons = on; }),
            `<span class="stack">${sampleName('premium')}<span class="arrow">↓</span>${sampleName(null)}</span>`)));
    }

    function emojiSection() {
      const E = settings.emoji;
      // − [n] + : digits only, 0 to 99.
      const setMax = (n) => save((s) => { s.emoji.max = Math.max(0, Math.min(99, n)); s.emoji.mode = 'more'; });
      const input = h('input', {
        type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '2', value: String(E.max), 'aria-label': 'Most emojis allowed',
        onkeydown: (e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setMax(E.max + (e.key === 'ArrowUp' ? 1 : -1)); return; }
          if (e.key.length === 1 && !/[0-9]/.test(e.key) && !e.ctrlKey && !e.metaKey) e.preventDefault();
        },
        oninput: (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 2); if (v !== e.target.value) e.target.value = v; },
        onchange: (e) => setMax(parseInt(e.target.value, 10) || 0),
      });
      const max = h('span', { class: 'stepper' },
        h('span', { class: 'num' },
          h('button', { type: 'button', 'aria-label': 'Fewer', disabled: E.max <= 0, onclick: () => setMax(E.max - 1) }, '−'),
          input,
          h('button', { type: 'button', 'aria-label': 'More', disabled: E.max >= 99, onclick: () => setMax(E.max + 1) }, '+')),
        'emojis');
      return h('section', {},
        h('h2', {}, 'Emojis'),
        h('p', { class: 'hint' }, 'For feeds that look like a slot machine 🎰🚀🔥.'),
        radioRows('Emojis', [
          ['off', 'Off', 'Emojis don’t matter.'],
          ['any', 'Hide anything with an emoji', 'Even one, in the written text.'],
          ['more', 'Hide anything with more than', 'Emojis in names don’t count.', max],
        ], E.mode, (k) => save((s) => { s.emoji.mode = k; })));
    }

    function aiImageSection() {
      return h('section', {},
        h('h2', {}, 'AI images'),
        h('p', { class: 'hint' }, 'Images that LinkedIn marks with the ',
          h('span', { class: 'cr', title: 'Content Credentials', html: CR_ICON }),
          ' (Content Credentials) badge in their corner, which says they were made or edited with AI.'),
        radioRows('AI images', [
          ['off', 'Off', 'AI images are shown.'],
          ['image', 'Hide the image', `A grey box says “AI-generated image hidden by ${CONFIG.name}”. Click it to see the image.`],
          ['post', 'Hide the whole post', 'Like any other rule: “Post hidden · has an AI-generated image”.'],
        ], settings.aiImages.mode, (k) => save((s) => { s.aiImages.mode = k; })));
    }

    function syncSection() {
      return h('section', { class: 'keep' },
        h('h2', {}, 'Sync'),
        h('div', { class: 'rows' },
          switchRow('Sync with your other computers', syncOn
            ? 'Settings, rules and stats follow you through Chrome sync, like bookmarks.'
            : 'Off: settings, rules and stats stay on this computer only.', syncOn, async (on) => {
            await store.setSync(on);
            syncOn = on;
            [settings, stats] = await Promise.all([store.load(), store.loadStats()]);
            syncNote = on ? 'Sync is on. This computer’s rules were added to the synced ones.' : 'Sync is off for this computer. Your other computers keep syncing.';
            draw();
          })),
        syncNote ? h('div', { class: 'msg sync-note', style: 'margin-top:8px' }, syncNote) : null);
    }

    function statsSection() {
      const sum = S.summarize(stats);
      const max = Math.max(1, ...sum.series.map((d) => d.n));
      const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const topMax = Math.max(1, ...sum.topRules.map((r) => r.n));
      return h('section', { class: 'keep stats' },
        h('div', { class: 'stats-head' },
          h('div', {}, h('h2', {}, 'Stats'), h('p', { class: 'hint', style: 'margin:0' }, stats.local
            ? 'Kept on this computer only. Nothing is sent anywhere.'
            : stats.devices > 1
            ? `Added up from ${stats.devices} computers through Chrome sync. Nothing is sent anywhere else.`
            : 'Synced to your other computers by Chrome, like your rules. Nothing is sent anywhere else.')),
          toggle(settings.trackStats, (on) => save((s) => { s.trackStats = on; }), 'Count what gets hidden', false, 'Count')),
        settings.trackStats ? [
          h('div', { class: 'tiles' },
            h('div', { class: 'tile' }, h('b', {}, sum.today.toLocaleString()), h('span', {}, 'hidden today')),
            h('div', { class: 'tile' }, h('b', {}, sum.week.toLocaleString()), h('span', {}, 'last 7 days')),
            h('div', { class: 'tile' }, h('b', {}, sum.total.toLocaleString()), h('span', {}, `since ${day(sum.since)}`))),
          h('div', { class: 'chart', role: 'img', 'aria-label': 'Items hidden per day, last 14 days' },
            sum.series.map((d, i) => h('div', {
              class: [d.n ? '' : 'zero', i === sum.series.length - 1 ? 'today' : ''].join(' ').trim(),
              style: `height:${Math.round((d.n / max) * 100)}%`, title: `${day(d.day)}: ${d.n}`,
            }))),
          h('div', { class: 'axis' }, h('span', {}, day(sum.series[0].day)), h('span', {}, 'today')),
          h('div', { class: 'kinds' },
            h('span', {}, h('b', {}, (sum.byKind.post || 0).toLocaleString()), ' posts'),
            h('span', {}, h('b', {}, (sum.byKind.comment || 0).toLocaleString()), ' comments'),
            h('span', {}, h('b', {}, (sum.byKind.panel || 0).toLocaleString()), ' boxes')),
          sum.topRules.length ? h('div', { class: 'top' }, h('b', {}, 'Top reasons'),
            h('ul', {}, sum.topRules.map((r) => h('li', {}, h('span', {}, r.label), h('span', { class: 'n' }, r.n.toLocaleString()),
              h('span', { class: 'meter' }, h('i', { style: `width:${Math.round((r.n / topMax) * 100)}%` })))))) : null,
        ] : null,
        h('div', { class: 'actions' },
          h('button', { class: 'btn secondary', type: 'button', onclick: async () => download(`${CONFIG.name.toLowerCase()}-backup-${S.dayKey()}.json`, await store.exportAll()) }, 'Save backup file'),
          h('button', {
            class: 'btn secondary', type: 'button', onclick: () => {
              const file = h('input', { type: 'file', accept: 'application/json,.json' });
              file.addEventListener('change', async () => {
                try {
                  await store.importAll(JSON.parse(await file.files[0].text()));
                  message = { text: 'Backup restored.' };
                } catch (e) { message = { err: true, text: e.message }; }
                draw();
              });
              file.click();
            },
          }, 'Restore backup'),
          h('button', {
            class: 'btn danger', type: 'button', onclick: async (e) => {
              if (e.target.dataset.armed == null) { e.target.dataset.armed = ''; e.target.textContent = stats.local ? 'Click again to reset' : 'Click again to reset on every computer'; return; }
              await store.resetStats();
            },
          }, 'Reset stats')),
        message ? h('div', { class: `msg${message.err ? ' err' : ''}`, style: 'margin-top:8px' }, message.text) : null,
      );
    }

    // What each tab holds.
    function tabContent() {
      switch (tab) {
        case 'content': return [
          h('section', {},
            h('h2', {}, 'Keywords'),
            h('p', { class: 'hint' }, 'Hide posts and comments that contain these words.'),
            adder('keywords', 'keyword', 'e.g. crypto, or ai + hiring'),
            ruleList('keywords', 'keyword'),
            howRulesWork()),
          languageSection(),
          emojiSection()];
        case 'people': return [
          h('section', {},
            h('h2', {}, 'People and pages'),
            h('p', { class: 'hint' }, 'Hide what someone posts or comments, what mentions them, or both, without blocking or unfollowing them. They won’t know. ',
              'Paste their profile or page address, ', h('code', {}, '/in/simon-diff'), ', or just ', h('code', {}, 'simon-diff'), '. ',
              'Or use the ', h('b', {}, 'Hide posts'), ' button on their profile.'),
            adder('profiles', 'profile', 'linkedin.com/in/simon-diff, or simon-diff'),
            ruleList('profiles', 'profile')),
          badgeSection()];
        case 'media': return [
          aiImageSection(),
          h('section', {},
            h('h2', {}, 'Pictures'),
            h('p', { class: 'hint' }, 'A grey placeholder takes their place, everywhere on LinkedIn.'),
            h('div', { class: 'cards' },
              optionCard('Profile pictures', 'Everyone’s, yours included.', P.avatars, !!settings.avatars.people, (on) => save((s) => { s.avatars.people = on; })),
              optionCard('Company and school logos', 'Page logos.', P.logos, !!settings.avatars.logos, (on) => save((s) => { s.avatars.logos = on; }))))];
        case 'ads': return [
          h('section', {},
            h('h2', {}, 'Ads and boxes'),
            h('p', { class: 'hint' }, 'Tick what you’d rather not see.'),
            h('div', { class: 'rows' }, PANEL_OPTIONS.map(([id, title, sub]) =>
              checkRow(title, sub, !!settings.panels[id], (on) => save((s) => { s.panels[id] = on; })))))];
        default: return [
          h('section', {},
            h('h2', {}, 'When something is hidden'),
            h('p', { class: 'hint' }, 'Applies to posts, comments and boxes alike.'),
            h('div', { class: 'seg', role: 'group', 'aria-label': 'When something is hidden' },
              [['collapse', 'Collapse to one line'], ['remove', 'Remove completely']].map(([k, l]) => h('button', {
                type: 'button', 'aria-pressed': String(settings.mode === k), onclick: () => save((s) => { s.mode = k; }),
              }, l))),
            h('div', { class: 'mode-preview' },
              modePreview(settings.mode),
              h('p', {}, settings.mode === 'remove'
                ? 'Hidden items are simply gone. The feed closes up around them. (Hover the picture to see it again.)'
                : ['Each hidden item shrinks to one line that says which rule hid it, with a ', h('b', {}, 'Show'), ' button to see it anyway.']))),
          syncSection(),
          statsSection()];
      }
    }

    // In the dialog, the window grows or shrinks to the new tab's content,
    // smoothly (up to the screen's height; past that the content scrolls).
    function switchTab(id) {
      if (id === tab) return;
      const from = panel.getBoundingClientRect().height;
      tab = id;
      draw();
      panel.querySelector('.body').scrollTop = 0;
      if (!opts.onClose) return;
      const to = panel.getBoundingClientRect().height;
      if (Math.abs(to - from) < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      panel.style.height = `${from}px`;
      panel.getBoundingClientRect(); // apply it before animating
      panel.style.transition = 'height .22s cubic-bezier(.2,.8,.2,1)';
      panel.style.height = `${to}px`;
      const done = () => { panel.style.height = ''; panel.style.transition = ''; };
      panel.addEventListener('transitionend', done, { once: true });
      setTimeout(done, 400);
    }

    function draw() {
      if (!settings) return;
      const body0 = panel.querySelector('.body');
      const scroll = body0 ? body0.scrollTop : 0;
      panel.replaceChildren(
        h('header', {},
          h('img', { src: store.assetUrl('icons/icon48.png'), alt: '' }),
          h('div', { class: 'title' },
            h('h1', {}, CONFIG.name),
            h('div', { class: 'status' }, settings.enabled ? h('b', {}, 'Filtering is on') : h('b', { class: 'off' }, 'Paused: nothing is hidden'))),
          toggle(settings.enabled, (on) => save((s) => { s.enabled = on; }), settings.enabled ? 'Pause filtering' : 'Turn filtering on', false, 'Filtering'),
          opts.onClose ? h('button', { class: 'close', type: 'button', 'aria-label': 'Close', onclick: opts.onClose },
            h('span', { html: '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M13.42 12L20 18.58 18.58 20 12 13.42 5.42 20 4 18.58 10.58 12 4 5.42 5.42 4 12 10.58 18.58 4 20 5.42z"/></svg>' })) : null),
        h('nav', { class: 'tabs', role: 'tablist', 'aria-label': 'Settings' }, TABS.map(([id, label]) => h('button', {
          type: 'button', role: 'tab', id: `tab-${id}`, 'aria-selected': String(tab === id), 'aria-controls': 'tab-panel',
          onclick: () => switchTab(id),
        }, label))),
        h('div', { class: `body${settings.enabled ? '' : ' paused'}`, id: 'tab-panel', role: 'tabpanel', 'aria-labelledby': `tab-${tab}` },
          tabContent()),
        h('footer', {}, `${CONFIG.fullName} v${store.version()} · free and open source · `,
          h('a', { href: CONFIG.repoUrl, target: '_blank', rel: 'noopener' }, 'GitHub'), ' · ',
          h('a', { href: `${CONFIG.repoUrl}/issues`, target: '_blank', rel: 'noopener' }, 'Report a problem')),
      );
      const body = panel.querySelector('.body');
      if (body) body.scrollTop = scroll;
      if (focusRule) {
        const id = focusRule;
        const li = [...panel.querySelectorAll('li[data-rule-id]')].find((x) => x.dataset.ruleId === id);
        if (li) setTimeout(() => li.scrollIntoView({ block: 'center' }), 0);
        focusRule = null;
      }
    }

    Promise.all([store.load(), store.loadStats(), store.syncEnabled()]).then(([s, st, on]) => { settings = s; stats = st; syncOn = on; draw(); });
    store.onChange((s) => { settings = s; draw(); });
    // Stats change while you scroll the feed: redraw only their section, so
    // nothing you're typing elsewhere in the panel gets wiped.
    store.onStatsChange((st) => {
      stats = st;
      const old = panel.querySelector('section.stats');
      if (old && settings) old.replaceWith(statsSection());
    });
    return panel;
  }

  root.LF = Object.assign(root.LF || {}, { settingsUI: { render } });
})(globalThis);
