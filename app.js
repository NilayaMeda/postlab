import {metrics, reactions, predictionMetrics, goals, demo, simulate} from './model.mjs';
import {uploadFormats, saveMedia, readMedia, deleteMedia, screenshotPng} from './media.mjs';

const paths = {
  flask:'<path d="M9 3h6m-5 0v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 15h8"/>',
  users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M16 3a4 4 0 0 1 0 8"/><circle cx="9" cy="7" r="4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chart:'<path d="M4 4v16h16M8 15l4-4 3 2 5-6m-4 0h4v4"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.2 9a2.8 2.8 0 0 1 5.6 0c0 2-2.8 2-2.8 4m0 3h.01"/>',
  spark:'<path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2Zm7 0v4m2-2h-4"/>',
  pen:'<path d="m4 16 11-11 4 4L8 20H4v-4Zm9-9 4 4M13 20h7"/>',
  eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  x:'<path d="m6 6 12 12M18 6 6 18"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
document.querySelectorAll('[data-icon]').forEach(element => element.innerHTML = icon(element.dataset.icon));
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);
const extraMetrics = [
  ...reactions,
  ['saves','Saves'], ['sends','Sends'], ['profileViews','Profile views'],
  ['linkClicks','Link clicks'], ['videoViews','Video views']
];
const actualMetrics = [...metrics, ...extraMetrics];
const blankDraft = {name:'', format:'Text', text:'', profile:'demo', goal:'impressions'};
const initial = {imports:{}, profiles:[], history:[], draft:{...blankDraft}, latest:null};
let state = initial;
try { state = JSON.parse(localStorage.getItem('postlab-v1')) || initial; } catch {}
const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
const names = {simulator:'Simulator', audience:'Audience Profiles', history:'Test History', results:'Actual Results'};
const formatNumber = new Intl.NumberFormat().format;
const goalName = key => goals.find(([id]) => id === key)?.[1];
const profiles = () => [...state.profiles, demo];
const activeProfile = () => profiles().find(profile => profile.id === state.draft.profile) || demo;
const range = values => values.map(formatNumber).join('–');
const date = value => new Date(value).toLocaleString([], {dateStyle:'medium', timeStyle:'short'});
const selected = new Set();
const importLabels = [...predictionMetrics,['engagements','Engagements'],['linkClicks','Link clicks']];
const importedPosts = id => state.imports?.[id] || [];

function mergePosts(...groups) {
  const records = new Map();
  for (const post of groups.flat()) {
    const activity = post.url.match(/(?:activity|ugcpost)[-:](\d+)/i);
    const key = activity ? 'linkedin:' + activity[1] : post.url || JSON.stringify([post.date,post.text]);
    const previous = records.get(key);
    records.set(key, {
      url:post.url || previous?.url || '',
      text:post.text || previous?.text || '',
      date:post.date || previous?.date || '',
      metrics:{...previous?.metrics, ...post.metrics}
    });
  }
  return [...records.values()].sort((a,b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
}

function summarizePosts(posts) {
  const averages = {};
  const counts = {};
  for (const [key] of importLabels) {
    const values = posts.map(post => post.metrics[key]).filter(value => value != null);
    if (values.length) {
      averages[key] = Math.round(values.reduce((sum,value) => sum+value,0) / values.length);
      counts[key] = values.length;
    }
  }
  const wordCounts = new Map();
  const ignored = new Set('about after again also another before being could first going having linkedin might people really should since still their them there these thing think those through today very want well were what when where which while will with work working world would years your'.split(' '));
  for (const post of posts) {
    const words = new Set(post.text.replace(/https?:\/\/\S+/g,'').toLowerCase().match(/[\p{L}]{5,}/gu) || []);
    for (const word of words) if (!ignored.has(word)) wordCounts.set(word,(wordCounts.get(word) || 0)+1);
  }
  const topics = [...wordCounts].filter(([,count]) => count >= 2).sort((a,b) => b[1]-a[1]).slice(0,6).map(([word]) => word);
  return {count:posts.length, averages, counts, topics};
}

function linkedInDialog(id = '') {
  const existing = id && profiles().find(item => item.id === id);
  const available = state.profiles.map(item => option(item.id,item.name,id)).join('');
  showDialog('Import LinkedIn history', `<p class="muted">Upload an account data ZIP or its Shares.csv for post text. Add a Content Analytics XLSX or per-post CSV for impressions and engagement.</p>
    <form id="linkedin-import">
      <div class="fields">
        <div class="wide"><label for="import-profile">Save to</label><select id="import-profile" name="profile">${option('','New audience profile',id)}${available}</select></div>
        <div class="wide" id="import-name-wrapper" ${existing ? 'hidden' : ''}>${field('name','New profile name','My LinkedIn audience','maxlength="80"')}</div>
        <div class="wide media-slot"><label for="linkedin-files">LinkedIn export files</label><input id="linkedin-files" name="files" type="file" multiple required accept=".zip,.csv,.xlsx">
          <p class="muted media-hint">Choose up to 3 files, each under 30 MB. Files are processed on the server. Imported post history is saved in this browser.</p>
          <p class="media-status" role="status"></p>
        </div>
      </div>${footer('Read export')}
    </form>`);
}

async function readLinkedIn(form, data) {
  const files = [...form.elements.files.files];
  const status = form.querySelector('.media-status');
  const name = data.name.trim();
  if (!data.profile && !name) { status.textContent = 'Enter a profile name.'; return; }
  if (!files.length || files.length > 3) { status.textContent = 'Choose one to three export files.'; return; }
  if (files.some(file => file.size > 30 * 1024 ** 2 || !/\.(zip|csv|xlsx)$/i.test(file.name))) {
    status.textContent = 'Choose ZIP, CSV, or XLSX files under 30 MB.';
    return;
  }
  const controls = [...form.elements];
  controls.forEach(control => control.disabled = true);
  try {
    const groups = [];
    for (const file of files) {
      status.textContent = 'Reading ' + file.name + '…';
      const response = await fetch('/api/linkedin-import?' + file.name.split('.').pop().toLowerCase(),
        {method:'POST',body:file,signal:AbortSignal.timeout(45000)});
      const result = (response.headers.get('Content-Type') || '').includes('application/json') ? await response.json() : {};
      if (!response.ok) throw new Error(result.error || 'The import service could not read that file.');
      groups.push(result.posts);
    }
    if (!form.isConnected || !dialog.open) return;
    const pending = mergePosts(...groups);
    if (!pending.length) throw new Error('No post rows found. For impressions, export a report that includes post URLs or post text. Daily totals cannot be assigned to posts.');
    const posts = mergePosts(importedPosts(data.profile),pending);
    if (posts.length > 1000) throw new Error('This profile would exceed 1,000 imported posts. Try a shorter export or a new profile.');
    const summary = summarizePosts(posts);
    const target = data.profile;
    showDialog('Review LinkedIn import', `<p class="muted">${formatNumber(pending.length)} post${pending.length === 1 ? '' : 's'} found. ${formatNumber(posts.length)} total after merging with this profile’s history.</p>
      ${summary.counts.impressions == null ? '<p class="muted">This import has post history without per-post impressions. Add a Content Analytics export to include impression averages.</p>' : ''}
      ${importSummary(summary)}<form id="linkedin-confirm">${footer('Save import')}</form>`);
    document.querySelector('#linkedin-confirm').addEventListener('submit', event => {
      event.preventDefault();
      event.stopPropagation();
      const profile = state.profiles.find(item => item.id === target);
      const id = profile?.id || crypto.randomUUID();
      const nextProfile = {...(profile || {id,name,mix:75,size:null}), imported:summary};
      const previousState = state;
      state = {...state, imports:{...state.imports,[id]:posts},
        profiles:profile ? state.profiles.map(item => item.id === id ? nextProfile : item) : [nextProfile,...state.profiles],
        draft:{...state.draft,profile:id}};
      if (!save()) {
        state = previousState;
        toast('There isn’t enough browser storage to save this import.');
        return;
      }
      dialog.close();
      render();
      toast('LinkedIn history imported.');
    });
  } catch (error) {
    if (form.isConnected) status.textContent = error.name === 'TimeoutError' ? 'The import timed out. Try a smaller export.' : error.message;
  } finally {
    if (form.isConnected) controls.forEach(control => control.disabled = false);
  }
}

function importSummary(summary) {
  return `<div class="metrics import-metrics">${importLabels.filter(([key]) => summary.counts[key]).map(([key,label]) => `<div class="metric"><span>Avg. ${label.toLowerCase()}</span><strong>${formatNumber(summary.averages[key])}</strong><span>${formatNumber(summary.counts[key])} posts</span></div>`).join('')}</div>`;
}

function showImportedHistory(profile) {
  const posts = importedPosts(profile.id);
  showDialog('Imported LinkedIn posts', `<p class="muted">${formatNumber(posts.length)} posts saved for ${escape(profile.name)}.</p>${importSummary(profile.imported)}
    <div class="stack import-posts">${posts.map(post => `<article class="card">
      <p class="muted">${escape(post.date || 'Date unavailable')}${post.url ? ` · <a class="text-button" href="${escape(post.url)}" target="_blank" rel="noopener noreferrer">View post</a>` : ''}</p>
      ${post.text ? `<p class="details-text">${escape(post.text)}</p>` : ''}
      <p class="muted">${importLabels.filter(([key]) => post.metrics[key] != null).map(([key,label]) => formatNumber(post.metrics[key]) + ' ' + label.toLowerCase()).join(' · ') || 'Post metrics unavailable'}</p>
    </article>`).join('')}</div>`);
}
let timer;
let mediaUploadPending = false;
const mediaUrls = new Map();

function mediaSlot(draft) {
  const config = uploadFormats[draft.format];
  if (!config) return '';
  const media = draft.media?.format === draft.format ? draft.media : null;
  return `<div class="wide media-slot"><label for="draft-media">${config.label} <span class="muted">(optional)</span></label>
    <input id="draft-media" type="file" accept="${config.accept}" ${config.multiple ? 'multiple' : ''}>
    <p class="muted media-hint">${{Image:'PNG, JPEG, WebP or GIF',Carousel:'Select slide images in order, or upload one PDF',Video:'MP4, WebM or MOV'}[draft.format]} · Up to ${config.limit} MB</p>
    <p class="media-status" role="status"></p>${media ? mediaPreview(media) + button('Remove media','remove-media',null,'text-button') : ''}
  </div>`;
}

function mediaPreview(media) {
  return `<div class="media-preview" data-media-id="${media.id}"><p class="muted">${media.names.map(escape).join(' · ')}</p></div>`;
}

async function loadPreviews(container) {
  for (const element of container.querySelectorAll('[data-media-id]')) {
    try {
      const id = element.dataset.mediaId;
      let assets = mediaUrls.get(id);
      if (!assets) {
        const files = await readMedia(id);
        if (!files || !element.isConnected) continue;
        assets = files.map(file => ({url:URL.createObjectURL(file), type:file.type, name:file.name}));
        mediaUrls.set(id, assets);
      }
      if (!element.isConnected) continue;
      const list = document.createElement('div');
      list.className = 'media-assets';
      for (const {url,type,name} of assets) {
        const item = document.createElement(type.startsWith('image/') ? 'img' : type.startsWith('video/') ? 'video' : 'a');
        if (item.tagName === 'A') {
          item.href = url;
          item.download = name;
          item.textContent = 'Download ' + name;
        } else {
          item.src = url;
          if (item.tagName === 'IMG') item.alt = name;
          else { item.controls = true; item.preload = 'metadata'; item.setAttribute('aria-label',name); }
        }
        list.append(item);
      }
      element.prepend(list);
    } catch {
      if (element.isConnected) element.insertAdjacentHTML('beforeend','<p class="muted">Media preview unavailable.</p>');
    }
  }
}

function releaseMedia(media) {
  if (!media || state.draft.media?.id === media.id || state.history.some(row => row.media?.id === media.id)) return;
  mediaUrls.get(media.id)?.forEach(asset => URL.revokeObjectURL(asset.url));
  mediaUrls.delete(media.id);
  deleteMedia(media.id).catch(() => {});
}

function toast(message) {
  const node = document.querySelector('#toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => node.classList.remove('show'), 3000);
}
function save() {
  try { localStorage.setItem('postlab-v1', JSON.stringify(state)); }
  catch { toast('Browser storage is unavailable. Changes will last for this session.'); return false; }
  return true;
}
const tile = name => `<span class="tile">${icon(name)}</span>`;
const button = (label, action, glyph, style = 'outline small') => `<button type="button" class="${style === 'text-button' ? style : 'button ' + style}" data-action="${action}">${glyph ? icon(glyph) : ''}${label}</button>`;
const cardHead = (glyph, title, sub) => `<div class="card-head">${tile(glyph)}<div><h3>${title}</h3><p>${sub}</p></div></div>`;
const empty = (glyph, title, sub) => `<div class="empty">${tile(glyph)}<div><strong>${title}</strong><p>${sub}</p></div></div>`;
const heading = (title, sub, action = '') => `<div class="section-heading page-heading"><div><h1>${title}</h1><p>${sub}</p></div>${action}</div>`;
const option = (value, label, current) => `<option value="${escape(value)}"${current === value ? ' selected' : ''}>${escape(label)}</option>`;
const descriptor = profile => [profile.industry, profile.roles, profile.region].filter(Boolean).join(' · ');
const hero = `<section class="hero"><div class="hero-content"><span class="eyebrow">${icon('spark')} LINKEDIN CONTENT LAB</span><h1>Test before you post.</h1><p>Simulate how your LinkedIn content might perform with an audience modeled on yours.</p></div><div class="art" aria-hidden="true"><span class="orbit"></span><span class="orbit two"></span><span class="orbit three"></span><span class="star s1">✦</span><span class="star s2">✧</span><span class="star s3">✦</span><span class="star s4">✧</span><div class="art-card back"></div><div class="art-card"><div class="art-head"><span class="art-avatar">${icon('users')}</span><span class="art-lines"><i></i><i></i></span></div><i></i><i></i><i></i></div><div class="art-badge">${icon('chart')}</div></div></section>`;
function simulator() {
  const draft = state.draft;
  const profile = activeProfile();
  const row = state.history.find(entry => entry.id === state.latest);
  return `${hero}<div class="section-heading"><div><h2>New simulation</h2><p>Choose an audience and a goal, then give your draft a test run.</p></div>${button('Test history','history','clock')}</div>
  <form id="simulation" class="grid" autocomplete="off">
    <section class="card">${cardHead('pen','Post draft','Add the content you want to test.')}
    <div class="fields"><div><label for="draft-name">Draft name <span class="muted">(optional)</span></label><input id="draft-name" name="name" maxlength="80" placeholder="e.g. Launch announcement – V1" value="${escape(draft.name)}"></div>
    <div><label for="format">Post format</label><select id="format" name="format">${['Text','Image','Carousel','Video'].map(value => option(value,value,draft.format)).join('')}</select></div>
    <div class="wide"><label for="post">Post content</label><textarea id="post" name="text" required maxlength="3000" placeholder="Paste or write your LinkedIn post here…">${escape(draft.text)}</textarea><div class="counter">${button('Load example','example',null,'text-button')}<span id="counter">${formatNumber(draft.text.length)} / 3,000</span></div></div>${mediaSlot(draft)}</div></section>
    <section class="card">${cardHead('users','Audience & goal','Set who sees your post and what matters most.')}
    <label for="profile">Audience profile</label><select id="profile" name="profile">${profiles().map(item => option(item.id,item.name,profile.id)).join('')}</select>
    <div class="audience-meta"><span id="profile-meta">${escape(descriptor(profile) || 'Broad professional audience')}</span> · ${button('New profile','profile-new',null,'text-button')}</div>
    <label class="mini-label">Audience mix</label><div class="mix" aria-hidden="true"><i style="width:${profile.mix}%"></i></div><div class="legend"><span><b>${profile.mix}%</b> Profile audience</span><span><b>${100-profile.mix}%</b> General audience</span></div>
    <div class="divider"></div><label id="goal-label">Primary goal</label><div class="goals" role="group" aria-labelledby="goal-label">${goals.map(([id,label,glyph]) => `<button type="button" class="goal ${draft.goal === id ? 'active' : ''}" aria-pressed="${draft.goal === id}" data-action="goal:${id}">${icon(glyph)}${label}</button>`).join('')}</div>
    <button type="submit" class="button run">${icon('spark')} Run simulation</button></section>
  </form>
  <section class="results-section" id="simulation-results"><div class="section-heading"><div><h2>Simulation results</h2><p>Estimated performance for your selected audience.</p></div></div>${row ? resultCard(row) : empty('chart','Ready when you are','Run a simulation to see estimated impressions, reach, follower growth, and leads.')}</section>`;
}
const retiredInsight = row => row.goal === 'followers' && row.method?.version !== 2;
function reactionEstimates(row) {
  if (!row.method || row.method.version !== 2) return '';
  return `<div class="reaction-estimates"><h4>Predicted audience reactions</h4><div class="metrics">${reactions.map(([id,label]) => `<div class="metric"><span>${label}</span><strong>${range(row.estimate[id])}</strong></div>`).join('')}</div></div>`;
}
function resultCard(row) {
  return `<article class="card"><div class="record"><div><h3 class="record-title">${escape(row.name)}</h3><p class="muted">${escape(row.profile.name)} · ${goalName(row.goal)} · ${row.calibration ? `${row.calibration} logged result${row.calibration === 1 ? '' : 's'} used` : 'Baseline estimate'}</p></div>${button(row.actual ? 'Edit actuals' : 'Log actuals',`actual:${row.id}`,'plus')}</div><div class="metrics">${metrics.map(([id,label]) => `<div class="metric ${id === row.goal ? 'focus' : ''}"><span>${label}</span><strong>${range(row.estimate[id])}</strong></div>`).join('')}</div>${reactionEstimates(row)}${row.insight && !retiredInsight(row) ? `<p class="muted">${escape(row.insight)}</p>` : ''}${methodology(row)}</article>`;
}
function methodology(row) {
  const factors = row.method;
  const profile = row.profile;
  if (factors?.version === 2) {
    const used = predictionMetrics.filter(([id]) => factors.calibrationCounts[id]).map(([id,label]) => `${label} (${factors.calibrationCounts[id]})`);
    return `<details class="method"><summary>How this estimate was made</summary><ol>
      <li><strong>Baseline.</strong> ${formatNumber(Math.round(factors.baseline))} impressions ${factors.usedAverage ? `from the profile’s historical average${factors.importedBaseline ? ' imported from LinkedIn' : ''}` : `from 55% of ${formatNumber(factors.followerCount)} ${profile.size == null ? 'assumed ' : ''}followers plus 80`}. Reach, followers and leads use saved averages where available. Reactions, comments and reposts use imported averages when available, with assumed rates for missing metrics.</li>
      <li><strong>Simulated audience.</strong> Each run uses ${factors.personaCount} synthetic readers, split into ${profile.mix}% profile audience and ${100-profile.mix}% general audience. Quiet readers, active contributors and opportunity seekers have different activity and response rates. About ${Math.round(factors.reachedCore*100)}% of simulated viewers came from the profile audience.</li>
      <li><strong>Feed and responses.</strong> The model scores the text for relevance to seeded topics${factors.importedTopics ? ' including recurring terms from your imported posts' : ''}, readability, questions and calls to action. It also uses the selected format. Across ${factors.rounds} feed rounds, reactions, comments and reposts can increase later exposure. Repeat views add impressions without increasing unique reach. Uploaded media contributes its format.</li>
      <li><strong>Calibration and range.</strong> ${used.length ? `Used same-profile actuals where available. Metrics and sample counts include ${used.join(', ')}. Response rates use actual reach or impressions when available.` : 'This profile has no usable logged results for calibration yet.'} Ranges use the middle 80% of ${factors.trialCount} simulated runs, widened for uncertainty and disagreement with actual results.</li>
    </ol><p class="muted">Behavior probabilities are heuristic. The ranges describe variation under this model. <a class="text-button" href="https://github.com/666ghj/MiroFish" target="_blank" rel="noopener noreferrer">MiroFish simulation approach</a></p></details>`;
  }
  const fallback = 'The model starts from your historical averages where available and uses follower count or defaults for missing stats.';
  const percent = ratio => (Math.round((ratio - 1) * 100) >= 0 ? '+' : '') + Math.round((ratio - 1) * 100) + '%';
  return `<details class="method"><summary>How this estimate was made</summary>
    <ol>
      <li><strong>Starting point.</strong> ${factors ? `Started at ${formatNumber(Math.round(factors.baseline))} impressions, ${factors.usedAverage ? 'using this profile’s historical average' : `using 55% of ${formatNumber(factors.followerCount)} ${profile.size == null ? 'assumed ' : ''}followers plus 80`}. Without a saved average, unique reach starts at 68% of impressions, new followers at 0.4%, and leads at 0.1%.` : fallback}</li>
      <li><strong>Audience mix.</strong> ${profile.mix}% profile audience and ${100-profile.mix}% general audience. The model checks whether the draft mentions terms from the profile and uses opening-line length for the general audience${factors ? ` (${percent(factors.distribution)} combined adjustment)` : ''}.</li>
      <li><strong>Draft and format.</strong> Opening-line length, paragraph structure and total length adjust the baseline. ${escape(row.format)} uses a preset format multiplier${factors ? ` (${percent(factors.format)})` : ''}. Follow prompts and lead calls to action affect their respective metrics. Media is saved for reference. The estimate uses its selected format.</li>
      <li><strong>Calibration and range.</strong> ${row.calibration ? `Used ${row.calibration} logged result${row.calibration === 1 ? '' : 's'} from this profile. Each metric adjusts toward its actual-to-baseline ratios where data is available.` : 'No published results had been logged for this profile before this test.'} ${factors ? `Ranges start at ±34% and narrow as data is logged. The width varies with available results for each metric. Unique reach is capped at impressions.` : 'Ranges narrow as results are logged.'}</li>
    </ol><p class="muted">These are directional estimates from a heuristic model. The ranges represent model uncertainty. They have no measured confidence level.</p></details>`;
}

function audience() {
  return `${heading('Audience Profiles','Save your audience demographics and past post averages for future simulations.',`<div class="actions">${button('Import LinkedIn history','linkedin-import')}${button('New profile','profile-new','plus','')}</div>`)}<div class="stack">${profiles().map(profile => `<article class="card record"><div><h3 class="record-title">${escape(profile.name)}</h3><p class="muted">${escape(descriptor(profile) || 'Broad professional audience')}</p><p class="muted">${profile.size == null ? '' : formatNumber(profile.size) + ' followers · '} ${profile.mix}% profile audience · ${100-profile.mix}% general audience</p>${profile.imported ? `<p class="muted">${formatNumber(profile.imported.count)} imported posts${profile.imported.counts.impressions ? ` · ${formatNumber(profile.imported.averages.impressions)} avg. impressions` : ''}</p>` : ''}</div><div class="actions">${profile.id !== 'demo' ? button('Import',`linkedin-import:${profile.id}`) : ''}${profile.imported ? button('Imported posts',`linkedin-posts:${profile.id}`) : ''}${button('Use profile',`use:${profile.id}`)}${button(profile.id === 'demo' ? 'Copy' : 'Edit',`profile:${profile.id}`,'pen')}</div></article>`).join('')}</div>`;
}
function history() {
  const compare = state.history.filter(row => selected.has(row.id));
  return `${heading('Test History','Reopen drafts and compare estimates across versions.',button('New test','fresh','plus',''))}<div class="stack">${compare.length >= 2 ? `<section class="card comparison"><h3>Compare drafts</h3><table><thead><tr><th>Draft</th>${predictionMetrics.map(([,label]) => `<th>${label}</th>`).join('')}</tr></thead><tbody>${compare.map(row => `<tr><th>${escape(row.name)}<br><small>${escape(row.profile.name)}</small></th>${predictionMetrics.map(([id]) => `<td>${row.estimate[id] ? range(row.estimate[id]) : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></section>` : ''}${state.history.length ? state.history.map(row => `<article class="card record"><div><h3 class="record-title">${escape(row.name)}</h3><p class="muted">${escape(row.profile.name)} · ${goalName(row.goal)} · ${date(row.time)}</p></div><div class="actions">${button(selected.has(row.id) ? 'Remove from comparison' : 'Compare',`compare:${row.id}`)}${button('View test',`test:${row.id}`)}${button('Use as draft',`reuse:${row.id}`,'pen')}${button(row.actual ? 'Edit actuals' : 'Log actuals',`actual:${row.id}`,'plus')}</div></article>`).join('') : empty('clock','No tests yet','Your simulations will appear here after your first run.')}</div>`;
}
function actualResults() {
  const rows = state.history.filter(row => row.actual);
  return `${heading('Actual Results','Compare published results with your estimates and calibrate future tests.', button('Log results','actual-picker','plus',''))}<div class="stack">${rows.length ? rows.map(row => `<article class="card"><div class="record"><div><h3 class="record-title">${escape(row.name)}</h3><p class="muted">${escape(row.profile.name)} · Logged ${date(row.actual.time)}</p></div>${button('Edit actuals',`actual:${row.id}`,'pen')}</div><div class="metrics">${actualMetrics.filter(([id]) => metrics.some(([key]) => id === key) || row.actual[id] != null).map(([id,label]) => `<div class="metric"><span>${label}</span><strong>${row.actual[id] == null ? '—' : formatNumber(row.actual[id])}</strong>${row.estimate[id] ? `<span>Estimate ${range(row.estimate[id])}</span>` : ''}</div>`).join('')}</div></article>`).join('') : empty('chart','No actual results yet','Log the numbers from a published post after running a simulation.')}</div>`;
}
function render() {
  const route = location.hash.slice(1);
  const page = Object.hasOwn(names, route) ? route : 'simulator';
  document.querySelector('#breadcrumb').textContent = names[page];
  document.querySelectorAll('[data-page]').forEach(link => {
    const active = link.dataset.page === page;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
  });
  main.innerHTML = {simulator, audience, history, results:actualResults}[page]();
  loadPreviews(main);
}
function go(page) {
  if (location.hash === '#' + page) render();
  else location.hash = page;
}
function showDialog(title, content) {
  dialog.innerHTML = button('Close','close','x','outline small close') + `<h2 id="dialog-title">${title}</h2>` + content;
  dialog.setAttribute('aria-labelledby','dialog-title');
  if (!dialog.open) dialog.showModal();
  loadPreviews(dialog);
}
const field = (key, label, value, attrs = '') => `<div><label for="field-${key}">${label}</label><input id="field-${key}" name="${key}" value="${escape(value)}" ${attrs}></div>`;
const numeric = 'type="number" min="0" max="1000000000" step="1"';
const footer = label => `<footer>${button('Cancel','close')}<button class="button" type="submit">${label}</button></footer>`;
function profileDialog(profile) {
  const id = profile && profile.id !== 'demo' ? profile.id : '';
  showDialog(id ? 'Edit audience profile' : 'New audience profile', `<p class="muted">Use demographics, historical averages, or both. Leave any unavailable averages blank.</p><form id="profile-form" data-id="${id}"><div class="fields">
  ${field('name','Profile name',id ? profile.name : '', 'required maxlength="80" placeholder="e.g. B2B founders"')}
  ${field('size','Follower count',profile?.size ?? '',numeric + ' placeholder="Optional"')}
  ${field('industry','Industries or interests',profile?.industry,'maxlength="160" placeholder="e.g. SaaS, consulting"')}
  ${field('roles','Typical roles',profile?.roles,'maxlength="160" placeholder="e.g. founders, operators"')}
  ${field('region','Top region',profile?.region,'maxlength="100" placeholder="e.g. North America"')}
  ${field('mix','Profile audience (%)',profile?.mix ?? 75,'required type="number" min="0" max="100" step="1"')}
  ${metrics.map(([key,label]) => field(key,'Avg. ' + label.toLowerCase(),profile?.[key],numeric)).join('')}</div>${footer('Save profile')}</form>`);
}
function actualDialog(row) {
  const showExtra = extraMetrics.some(([key]) => row.actual?.[key] != null);
  showDialog('Log actual results', `<p class="muted">Enter the numbers for <strong>${escape(row.name)}</strong> after publishing.</p>
    <form id="actual-form" data-id="${row.id}">
      <div class="media-slot screenshot-box"><label for="analytics-screenshot">Import a LinkedIn analytics screenshot</label>
        <input id="analytics-screenshot" type="file" accept="image/png,image/jpeg,image/webp">
        <p class="muted media-hint">Upload a clear screenshot in English. PostLab reads it on the server and fills editable counts without saving the image.</p>
        <p class="media-status" role="status"></p>
        <details class="ocr-text" hidden><summary>View detected text</summary><pre></pre></details>
      </div>
      <div class="fields">${metrics.map(([key,label]) => field(key,label,row.actual?.[key],numeric)).join('')}</div>
      <details class="method extra-metrics" ${showExtra ? 'open' : ''}><summary>More LinkedIn metrics</summary><div class="fields">${extraMetrics.map(([key,label]) => field(key,label,row.actual?.[key],numeric)).join('')}</div></details>
      ${footer('Save results')}
    </form>`);
}

document.addEventListener('change', async event => {
  const input = event.target;
  if (input.id === 'draft-media' && input.files.length) {
    const draft = state.draft;
    const format = draft.format;
    const before = draft.media;
    const status = input.parentElement.querySelector('.media-status');
    mediaUploadPending = true;
    input.disabled = true;
    status.textContent = 'Saving media…';
    try {
      const media = await saveMedia(format, [...input.files]);
      if (state.draft !== draft || draft.format !== format || draft.media !== before) { releaseMedia(media); return; }
      draft.media = media;
      save();
      releaseMedia(before);
      if (input.isConnected || document.querySelector('#simulation')) render();
    } catch (error) {
      status.textContent = error.message || 'Could not save media in this browser.';
      input.value = '';
      input.disabled = false;
    } finally {
      mediaUploadPending = false;
    }
  }
  if (input.id === 'analytics-screenshot' && input.files.length) {
    const form = input.form;
    const status = form.querySelector('.media-status');
    const raw = form.querySelector('.ocr-text');
    const submit = form.querySelector('[type=submit]');
    const snapshot = Object.fromEntries(actualMetrics.map(([key]) => [key,form.elements[key].value]));
    input.disabled = submit.disabled = true;
    raw.hidden = true;
    status.textContent = 'Reading screenshot…';
    try {
      const png = await screenshotPng(input.files[0]);
      const response = await fetch('/api/analytics', {method:'POST',body:png,signal:AbortSignal.timeout(30000)});
      if (!response.ok) throw new Error('Screenshot reader unavailable or unable to read this image.');
      const result = await response.json();
      let count = 0;
      for (const [key] of actualMetrics) {
        if (result.metrics[key] == null || form.elements[key].value !== snapshot[key]) continue;
        form.elements[key].value = result.metrics[key];
        form.elements[key].setCustomValidity('');
        if (extraMetrics.some(([id]) => key === id)) form.querySelector('.extra-metrics').open = true;
        count++;
      }
      raw.querySelector('pre').textContent = result.text;
      raw.hidden = !result.text.trim();
      status.textContent = count ? `Filled ${count} metric${count === 1 ? '' : 's'}. Check the counts before saving.` : 'No matching counts were filled. Review the detected text or enter your numbers below.';
    } catch (error) {
      status.textContent = error.name === 'TimeoutError' ? 'Screenshot reading timed out. Try a smaller crop.' : (error.message || 'Could not read the screenshot.');
    } finally {
      input.disabled = submit.disabled = false;
      input.value = '';
    }
  }
});
document.addEventListener('input', event => {
  const field = event.target;
  if (field.form?.id !== 'simulation' || !field.name) return;
  state.draft[field.name] = field.value;
  save();
  if (field.name === 'text') {
    field.setCustomValidity('');
    document.querySelector('#counter').textContent = formatNumber(field.value.length) + ' / 3,000';
  }
  if (field.name === 'profile' || field.name === 'format') {
    render();
    document.getElementById(field.id)?.focus();
  }
});
document.addEventListener('click', event => {
  const control = event.target.closest('[data-action], #guide');
  if (!control) return;
  const [action,id] = (control.dataset.action || 'guide').split(':');
  const row = state.history.find(item => item.id === id);
  switch (action) {
    case 'guide':
      showDialog('How it works', '<p>Save a profile with your follower count, audience demographics, or historical averages. The simulation blends that profile with a general professional audience.</p><p>Run a draft to get directional estimate ranges. Your goal highlights the matching metric and guides the suggestion. The model starts from profile averages or follower count, then simulates how different reader personas see and react to the draft across several feed rounds. Open “How this estimate was made” on any result to see its inputs.</p><p>Log actual results after publishing to calibrate future estimates for that profile. The model uses heuristics and your inputs. Profiles and results are stored in this browser.</p>');
      break;
    case 'goal':
      state.draft.goal = id;
      save();
      render();
      document.querySelector(`[data-action="goal:${id}"]`).focus();
      break;
    case 'example': {
      const post = document.querySelector('#post');
      post.value = 'Most product launches miss one thing: a clear reason to care.\n\nI asked five founders what they wish they had done before shipping. The most common answer was surprisingly simple: talk to three customers before writing a single feature spec.\n\nWhat would you do differently on your next launch?';
      post.dispatchEvent(new Event('input',{bubbles:true}));
      post.focus();
      break;
    }
    case 'history': go('history'); break;
    case 'fresh': {
      const media = state.draft.media;
      state.draft = {...blankDraft, profile:activeProfile().id};
      state.latest = null;
      save();
      releaseMedia(media);
      go('simulator');
      break;
    }
    case 'remove-media': {
      const media = state.draft.media;
      delete state.draft.media;
      save();
      releaseMedia(media);
      render();
      break;
    }
    case 'linkedin-import': linkedInDialog(id); break;
    case 'linkedin-posts': { const profile = profiles().find(item => item.id === id); if (profile?.imported) showImportedHistory(profile); break; }
    case 'profile-new': profileDialog(); break;
    case 'profile': profileDialog(profiles().find(item => item.id === id)); break;
    case 'use': state.draft.profile = id; save(); go('simulator'); break;
    case 'close': dialog.close(); break;
    case 'actual': if (row) actualDialog(row); break;
    case 'actual-picker':
      if (!state.history.length) { showDialog('Log actual results', '<p>Run a simulation first so your published results can be matched to a draft.</p>' + button('Go to simulator','start','flask','')); break; }
      showDialog('Choose a simulation', `<form id="actual-picker"><label for="actual-id">Simulation</label><select id="actual-id" name="id">${state.history.map(item => option(item.id,item.name + ' · ' + date(item.time))).join('')}</select>${footer('Continue')}</form>`);
      break;
    case 'start': dialog.close(); go('simulator'); break;
    case 'compare': if (selected.has(id)) selected.delete(id); else selected.add(id); render(); break;
    case 'test': if (row) showDialog(escape(row.name), resultCard(row) + `<p class="details-text profile-summary">${escape(row.text)}</p>${row.media ? mediaPreview(row.media) : ''}`); break;
    case 'reuse': {
      if (!row) break;
      const before = state.draft.media;
      state.draft = {media:row.media, name:row.name.slice(0,73) + ' (copy)', text:row.text, format:row.format, profile:row.profile.id, goal:row.goal};
      state.latest = null;
      save();
      releaseMedia(before);
      go('simulator');
      break;
    }
  }
});
document.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form));
  if (form.id === 'linkedin-import') { readLinkedIn(form,data); return; }
  if (form.id === 'simulation') {
    if (mediaUploadPending) { toast('Wait for the draft media to finish saving.'); return; }
    if (!data.text.trim()) {
      form.elements.text.setCustomValidity('Enter a post to simulate.');
      form.elements.text.reportValidity();
      return;
    }
    const profile = {...activeProfile()};
    const draft = {...state.draft, ...data, name:data.name.trim() || 'Untitled draft', text:data.text.trim()};
    if (draft.media?.format !== draft.format) delete draft.media;
    const id = crypto.randomUUID();
    const previousDraft = state.draft;
    const result = {...draft, ...simulate(draft,profile,state.history), id, profile, time:Date.now()};
    state.history.unshift(result);
    state.latest = id;
    state.draft = {...blankDraft, profile:profile.id, goal:draft.goal};
    const persisted = save();
    releaseMedia(previousDraft.media);
    render();
    document.querySelector('#simulation-results').scrollIntoView({block:'nearest'});
    if (persisted) toast('Simulation saved. Draft cleared.');
    return;
  }
  if (form.id === 'actual-picker') { actualDialog(state.history.find(item => item.id === data.id)); return; }
  const recorded = form.id === 'actual-form' ? actualMetrics : metrics;
  const numbers = Object.fromEntries(recorded.map(([key]) => [key,data[key] === '' ? null : Number(data[key])]));
  if (numbers.reach != null && numbers.impressions != null && numbers.reach > numbers.impressions) {
    const reach = form.elements.reach;
    reach.setCustomValidity('Unique reach must be at most the number of impressions.');
    reach.reportValidity();
    return;
  }
  let success;
  if (form.id === 'profile-form') {
    if (!data.name.trim()) {
      form.elements.name.setCustomValidity('Enter a profile name.');
      form.elements.name.reportValidity();
      return;
    }
    const existing = form.dataset.id;
    const id = existing || crypto.randomUUID();
    const profile = {...state.profiles.find(item => item.id === existing), ...data, ...numbers, name:data.name.trim(), size:data.size === '' ? null : Number(data.size), mix:Number(data.mix), id};
    if (existing) state.profiles = state.profiles.map(item => item.id === id ? profile : item);
    else { state.profiles.unshift(profile); state.draft.profile = id; }
    success = 'Audience profile saved.';
  } else if (form.id === 'actual-form') {
    if (actualMetrics.every(([key]) => numbers[key] == null)) {
      form.elements.impressions.setCustomValidity('Enter at least one actual metric.');
      form.elements.impressions.reportValidity();
      return;
    }
    const row = state.history.find(item => item.id === form.dataset.id);
    row.actual = {...numbers,time:Date.now()};
    success = 'Actual results saved. Future tests will use these results.';
  }
  dialog.close();
  render();
  if (save()) toast(success);
});
dialog.addEventListener('change', event => {
  if (event.target.id === 'import-profile') document.querySelector('#import-name-wrapper').hidden = Boolean(event.target.value);
});
dialog.addEventListener('input', () => dialog.querySelectorAll('input').forEach(input => input.setCustomValidity('')));
window.addEventListener('hashchange', () => { render(); window.scrollTo(0,0); });
render();
