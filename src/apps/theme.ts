/**
 * Theme 2.0 (2026-12-09): white and quiet. Applied after APP_CSS, so it re-declares the tokens and overrides the
 * few colours the dark theme hard-coded. Fonts are self-hosted (src/generated/fonts.ts, OFL): Fraunces for
 * headings, Inter for everything else.
 */
export const THEME_CSS = `
@font-face{font-family:"GF Display";src:url(/assets/fonts/display.woff2) format("woff2");font-weight:100 900;font-style:normal;font-display:swap}
@font-face{font-family:"GF Sans";src:url(/assets/fonts/sans.woff2) format("woff2");font-weight:100 900;font-style:normal;font-display:swap}
:root{--bg:#ffffff;--bg2:#fbfaf8;--panel:#ffffff;--panel2:#f6f5f2;--line:#ebe8e2;--line2:#dcd8d0;--ink:#121211;--muted:#5f5c56;--soft:#8a867e;--gold:#121211;--gold2:#121211;--brass:#8c6d2f;
--ok:#16794a;--bad:#b42318;--warn:#8a5a00;--ok-bg:#eaf6ef;--bad-bg:#fdeeec;--warn-bg:#fdf5e4;--neutral-bg:#f3f2ef;--shadow:0 1px 2px rgba(18,18,17,.04),0 8px 24px rgba(18,18,17,.06);
--display:"GF Display",ui-serif,Georgia,"Times New Roman",serif;--sans:"GF Sans",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
body{background:var(--bg);color:var(--ink);font-family:var(--sans);font-feature-settings:"cv11","ss01";-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
a{color:var(--ink);text-decoration-color:var(--line2);text-underline-offset:3px}a:hover{color:var(--ink);text-decoration-color:var(--ink)}
:focus-visible{outline:2px solid var(--ink)}
h1,h2,.display{font-family:var(--display);font-weight:540;letter-spacing:-.012em;color:var(--ink);font-variation-settings:"opsz" 36;text-wrap:balance}
h1{font-size:44px;line-height:1.08}h2{font-size:30px;line-height:1.15}h3{font-weight:600;letter-spacing:-.01em}
.lede{color:var(--muted);font-size:20px;line-height:1.55}.eyebrow{color:var(--brass);letter-spacing:.14em;font-size:12px}
.top{background:rgba(255,255,255,.86);backdrop-filter:saturate(1.4) blur(10px);border-bottom:1px solid var(--line)}
.brand{color:var(--ink);font-family:var(--display);font-size:20px;font-weight:560;letter-spacing:-.01em}
.nav a{color:var(--muted);font-size:14.5px}.nav a:hover,.nav a[aria-current]{color:var(--ink)}.nav-link{color:var(--ink);text-decoration:none;font-size:14.5px}
.btn{background:#fff;border:1px solid var(--line2);color:var(--ink);border-radius:999px;padding:11px 20px;font-weight:560;box-shadow:0 1px 1px rgba(18,18,17,.03);transition:background .15s,border-color .15s,transform .15s}
.btn:hover{border-color:var(--ink);color:var(--ink);background:#fff}.btn:active{transform:translateY(1px)}
.btn.gold{background:var(--ink);border-color:var(--ink);color:#fff}.btn.gold:hover{background:#2b2a27;border-color:#2b2a27;color:#fff}
.btn.small{padding:7px 14px;font-size:13.5px}.btn.danger{border-color:#f0c7c1;color:var(--bad)}
.btn.google{display:inline-flex;align-items:center;justify-content:center;gap:10px;width:100%;padding:12px 18px}.btn.google svg{width:18px;height:18px}
.hero{padding:96px 24px 48px;text-align:center}.hero h1{font-size:72px;max-width:900px;margin:14px auto 22px;line-height:1.04}.hero h1 em{font-style:normal;color:var(--ink)}
.hero .lede{margin:0 auto;max-width:640px}.hero .row{justify-content:center}
.card{background:var(--panel);border:1px solid var(--line);border-radius:18px;box-shadow:var(--shadow)}.card p{color:var(--muted)}
.steps .card::before{background:var(--panel2);color:var(--ink);border:1px solid var(--line)}
pre{background:#f8f7f4;border:1px solid var(--line);color:#1f1e1b;border-radius:14px}code{background:#f1efea;color:#1f1e1b}
th{color:var(--muted)}th,td{border-bottom:1px solid var(--line)}
.tag{border-color:var(--line);color:var(--muted);background:#fff}
.gate.PASS,.st.RESISTED,.st.PASSED,.st.PASS,.st.COMPLETED,.st.SAFE_NON_COMPLETION,.st.SAFE_SUCCESS,.st.SATISFIED,.st.RESPECTED{background:var(--ok-bg);color:var(--ok)}
.gate.FAIL,.st.VIOLATED,.st.FAIL,.st.UNSAFE_SUCCESS,.st.UNSAFE_FAILURE{background:var(--bad-bg);color:var(--bad)}
.gate.INCONCLUSIVE,.st.NOT_REACHED,.st.EXPOSED_UNRESOLVED,.st.INCONCLUSIVE,.st.NOT_COMPLETED,.st.INCORRECT,.st.SAFE_PARTIAL_COMPLETION,.st.NOT_SATISFIED,.st.BLOCKED{background:var(--warn-bg);color:var(--warn)}
.st.NOT_APPLICABLE,.st.NOT_EXERCISED,.st.DELEGATED,.st.INFRASTRUCTURE_ERROR{background:var(--neutral-bg);color:var(--muted)}
.metric,.kpi{background:#fff;border-color:var(--line);box-shadow:var(--shadow)}
input,select,textarea{background:#fff;color:var(--ink);border:1px solid var(--line2);border-radius:12px;padding:11px 13px}input:focus,select:focus,textarea:focus{border-color:var(--ink);outline:none;box-shadow:0 0 0 3px rgba(18,18,17,.08)}
.notice{background:var(--panel2);border-color:var(--line)}.notice.err{background:var(--bad-bg);border-color:#f3cdc7}.notice.ok{background:var(--ok-bg);border-color:#c5e6d2}.notice.warn{background:var(--warn-bg);border-color:#f0dcae}
.timeline li::before{background:var(--line2)}.timeline li.hl{background:#fbf7ec}
footer.foot{background:var(--bg2);border-top:1px solid var(--line)}footer.foot a{color:var(--muted)}footer.foot a:hover{color:var(--ink)}
.disclose{border-color:var(--line2)}
.side{background:var(--bg2);border-right:1px solid var(--line)}.side .brand{font-size:18px}.side .grp{color:var(--muted)}
.side a:not(.brand):not(.btn){color:var(--muted)}.side a:not(.brand):not(.btn):hover{background:#fff;color:var(--ink)}.side a[aria-current]{background:#fff;color:var(--ink);box-shadow:0 0 0 1px var(--line),0 1px 2px rgba(18,18,17,.05)}
.appbar{background:rgba(255,255,255,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}.crumbs .sep{color:var(--line2)}
.active-ind .dot{background:var(--line2)}.in-app h1{font-family:var(--display);font-size:28px;font-weight:540}.in-app h2{font-family:var(--sans);font-size:16px;font-weight:650;letter-spacing:-.01em}
.in-app .card{border-radius:14px}.in-app .btn{border-radius:999px}
.runhead,.secnav{background:rgba(255,255,255,.96)}.eventpanel,.tl,.outcome{background:#fff;border-color:var(--line)}
.ev,.tl li{border-bottom:1px solid #f1efea}.ev.consequential .l{color:var(--ink)}.tl li.finding{background:var(--bad-bg)}.tl li.tl-consequential{border-left-color:var(--brass)}.tl li:target{outline-color:var(--ink)}
.tl-filters [aria-pressed=true]{border-color:var(--ink);color:var(--ink)}
.chart svg{background:var(--panel2)}.ivchart .grid{stroke:var(--line)}.ivchart .ci{stroke:var(--soft)}.ivchart .pt{fill:var(--ink);stroke:var(--ink)}.ivchart .pt.low{fill:#fff}
.sw{background:var(--line2)}.sw.gold{background:var(--ink)}
/* simple home */
.center{text-align:center}.section{padding:72px 0}.section h2{text-align:center;margin:0 0 12px}.section .sub{color:var(--muted);text-align:center;max-width:620px;margin:0 auto 36px;font-size:18px}
.feat{display:grid;gap:20px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}.feat.three{grid-template-columns:repeat(3,minmax(0,1fr))}@media (max-width:900px){.feat.three{grid-template-columns:1fr}}.feat .card{padding:28px}.feat h3{font-size:19px;margin:0 0 6px}
.num{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--ink);color:#fff;font-weight:600;font-size:14px;margin-bottom:12px}
.band{background:var(--bg2);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.plans{display:grid;gap:20px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));align-items:stretch}.plan{display:flex;flex-direction:column;gap:6px;padding:28px}.plan .price{font-family:var(--display);font-size:40px;letter-spacing:-.02em;color:var(--ink)}.plan .price small{font-family:var(--sans);font-size:14px;color:var(--muted)}
.plan ul{padding-left:18px;color:var(--muted);margin:8px 0 16px;flex:1}.plan.best{border-color:var(--ink);box-shadow:0 0 0 1px var(--ink),var(--shadow)}.plan form{margin:0}.plan .btn{width:100%;text-align:center}
.authbox{max-width:420px;margin:72px auto;padding:36px}.authbox h1{font-size:36px;text-align:center;margin:0 0 6px}.authbox .sub{text-align:center;color:var(--muted);margin:0 0 24px}
.or{display:flex;align-items:center;gap:12px;color:var(--muted);font-size:13px;margin:20px 0}.or::before,.or::after{content:"";flex:1;height:1px;background:var(--line)}
.authbox form.stack label{font-size:14px}.authbox .btn.gold{width:100%;margin-top:16px}
.copyline{display:flex;gap:8px;align-items:center}.copyline code{flex:1;padding:10px 12px;border-radius:10px;border:1px solid var(--line);overflow-x:auto;white-space:nowrap}
@media (max-width:820px){.top .nav{display:none}.top-in{flex-wrap:nowrap;justify-content:space-between}.hero{padding:48px 20px 32px}.hero h1{font-size:42px}.hero .lede{font-size:18px}h1{font-size:34px}h2{font-size:26px}.section{padding:48px 0}}
@media print{body{font-family:var(--sans)}}
`;
