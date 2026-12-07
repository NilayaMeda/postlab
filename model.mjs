export const metrics = [
  ['impressions', 'Impressions'], ['reach', 'Unique reach'],
  ['followers', 'New followers'], ['leads', 'Leads']
];
export const reactions = [['reactions', 'Reactions'], ['comments', 'Comments'], ['reposts', 'Reposts']];
export const predictionMetrics = [...metrics, ...reactions];
export const goals = [
  ['impressions', 'Impressions', 'eye'], ['followers', 'Followers', 'users'], ['leads', 'Sales leads', 'target']
];
export const demo = {id:'demo', name:'Sample audience', industry:'Technology, marketing, founders', roles:'Marketers, founders, product leaders', region:'North America', size:2500, mix:75, impressions:1900, reach:1250, followers:9, leads:2};

const personas = [
  {name:'Quiet readers', activity:.85, reactions:.55, comments:.40, reposts:.45, followers:.75, leads:.75},
  {name:'Active contributors', activity:1.18, reactions:1.55, comments:1.85, reposts:1.55, followers:1.10, leads:.65},
  {name:'Opportunity seekers', activity:1.03, reactions:.90, comments:.85, reposts:.90, followers:1.20, leads:1.75}
];
const rounds = [.46,.19,.11,.07];
const trialCount = 32;
const agentCount = 640;
const actionKeys = [...reactions.map(([key]) => key), 'followers', 'leads'];
const keys = predictionMetrics.map(([key]) => key);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const quantile = (values, fraction) => [...values].sort((a,b) => a-b)[Math.round((values.length-1)*fraction)];

function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function topicTerms(text) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return new Set(words.filter(word => word.length >= 3).map(word => word.length > 4 ? word.replace(/s$/, '') : word));
}

function draftSignals(draft, profile) {
  const lines = draft.text.split(/\n/).map(line => line.trim()).filter(Boolean);
  const text = draft.text;
  const words = topicTerms(text);
  const topics = [profile.industry, profile.roles, profile.region, ...(profile.imported?.topics || [])].flatMap(value => (value || '').split(/[,;/]/)).map(value => value.trim()).filter(Boolean);
  const topicFit = topics.map(topic => {
    const terms = [...topicTerms(topic)];
    return terms.length ? terms.filter(word => words.has(word)).length / terms.length : 0;
  });
  const formats = {Text:1, Image:1.05, Carousel:1.12, Video:1.06};
  return {
    topicFit, format:formats[draft.format] ?? 1,
    hook:(lines[0]?.length ?? 0) <= 125 ? 1.05 : .91,
    readable:lines.length > 2 ? 1.06 : .97,
    length:text.length < 100 ? .78 + text.length / 455 : text.length > 1800 ? .92 : 1,
    question:text.includes('?') ? 1.48 : .85,
    shareValue:/\b(checklist|template|guide|steps|lessons|framework|data|research|examples?)\b/i.test(text) ? 1.38 : .95,
    follow:/\bfollow\b/i.test(text) ? 1.24 : 1,
    lead:/\b(dm|message|book|sign up|demo|contact|register)\b/i.test(text) ? 1.45 : .85
  };
}

function runPopulation(profileMix, signals, seed) {
  const random = randomSource(seed);
  const audience = Array.from({length:agentCount}, (_, index) => ({
    core:index < Math.round(agentCount * profileMix),
    persona:personas[Math.floor(random() * personas.length)],
    topic:Math.floor(random() * Math.max(1, signals?.topicFit.length || 0)),
    activity:.75 + random() * .5,
    seen:false
  }));
  const totals = Object.fromEntries(keys.map(key => [key,0]));
  const segments = [0,0];
  let carriedExposure = 0;
  rounds.forEach((exposure, round) => {
    let amplification = 0;
    for (const agent of audience) {
      const [feedRoll, reactionRoll, commentRoll, repostRoll] = [random(),random(),random(),random()];
      const fit = signals ? (agent.core ? .91 + .38 * (signals.topicFit[agent.topic] || 0) : .99) : 1;
      const appeal = signals ? signals.hook * signals.readable * signals.length * signals.format * fit : 1;
      const feed = clamp((exposure + carriedExposure * (agent.core ? .75 : 1.25)) * agent.persona.activity * agent.activity * appeal, 0, .95);
      if (feedRoll >= feed) continue;
      totals.impressions++;
      if (agent.seen) continue;
      agent.seen = true;
      totals.reach++;
      segments[agent.core ? 0 : 1]++;
      const react = .045 * agent.persona.reactions * fit * (signals?.readable ?? 1);
      const comment = .012 * agent.persona.comments * fit * (signals?.question ?? 1);
      const repost = .009 * agent.persona.reposts * fit * (signals?.shareValue ?? 1);
      totals.reactions += react;
      totals.comments += comment;
      totals.reposts += repost;
      totals.followers += .006 * agent.persona.followers * fit * (signals?.follow ?? 1);
      totals.leads += .002 * agent.persona.leads * fit * (signals?.lead ?? 1);
      if (reactionRoll < react) amplification += .25;
      if (commentRoll < comment) amplification += 1;
      if (repostRoll < repost) amplification += 3;
    }
    carriedExposure = Math.min(.22, (amplification / agentCount) * (round === 0 ? 3 : 2) + carriedExposure * .35);
  });
  return {totals, segments};
}

function populationForecast(draft, profile) {
  const signals = draftSignals(draft, profile);
  const profileMix = clamp((profile.mix ?? 75) / 100, 0, 1);
  const followerCount = profile.size ?? 1000;
  const imported = profile.imported?.averages;
  const baseline = profile.impressions ?? imported?.impressions ?? (followerCount * .55 + 80);
  const baselineReach = profile.reach ?? imported?.reach ?? baseline * .68;
  const anchors = {
    impressions:baseline, reach:baselineReach,
    followers:profile.followers ?? imported?.followers ?? baseline * .004, leads:profile.leads ?? imported?.leads ?? baseline * .001,
    reactions:imported?.reactions ?? baselineReach * .045, comments:imported?.comments ?? baselineReach * .012, reposts:imported?.reposts ?? baselineReach * .009
  };
  const scenarios = Array.from({length:trialCount}, (_, trial) => {
    const seed = (91427 + Math.imul(trial, 2654435761)) >>> 0;
    const {totals, segments} = runPopulation(profileMix, signals, seed);
    const reference = runPopulation(profileMix, null, seed).totals;
    return {values:Object.fromEntries(keys.map(key => [key, anchors[key] * totals[key] / Math.max(.001,reference[key])])), segments};
  });
  return {
    scenarios,
    uncalibrated:Object.fromEntries(keys.map(key => [key, mean(scenarios.map(item => item.values[key]))])),
    method:{
      version:2, baseline, followerCount, usedAverage:profile.impressions != null || imported?.impressions != null, format:signals.format,
      importedBaseline:profile.impressions == null && imported?.impressions != null,
      importedTopics:Boolean(profile.imported?.topics.length),
      personaCount:agentCount, trialCount, rounds:rounds.length,
      reachedCore:mean(scenarios.map(item => item.segments[0] / Math.max(1,item.segments[0] + item.segments[1])))
    }
  };
}

export function simulate(draft, profile, history) {
  const forecast = populationForecast(draft, profile);
  const entries = history.filter(entry => entry.profile.id === profile.id && entry.actual);
  const replayed = entries.map(entry => ({
    actual:entry.actual,
    baseline:entry.method?.version === 2 ? entry.uncalibrated : populationForecast(entry, entry.profile).uncalibrated
  }));
  const calibrationCounts = {};
  const estimate = {};
  for (const key of keys) {
    const conditional = actionKeys.includes(key);
    const reachAdjustment = conditional ? forecast.method.reachAdjustment : 1;
    const samples = replayed.flatMap(({actual,baseline}) => {
      if (actual[key] == null || baseline[key] <= 0) return [];
      const exposure = conditional ? actual.reach ?? actual.impressions : null;
      const baselineExposure = conditional ? (actual.reach != null ? baseline.reach : baseline.impressions) : null;
      if (exposure === 0) return [];
      const hasExposure = exposure != null && baselineExposure > 0;
      const expected = hasExposure ? baseline[key] * exposure / baselineExposure : baseline[key] * reachAdjustment;
      const weight = conditional && !hasExposure ? .5 : 1;
      return [{weight, ratio:clamp(actual[key] / expected, 0, 4)}];
    });
    calibrationCounts[key] = samples.length;
    const totalWeight = samples.reduce((sum,item) => sum + item.weight, 0);
    const factor = (3 + samples.reduce((sum,item) => sum + item.weight * item.ratio, 0)) / (3 + totalWeight);
    const values = forecast.scenarios.map(item => item.values[key] * factor * (reachAdjustment ?? 1));
    const disagreement = samples.length ? mean(samples.map(item => Math.abs(item.ratio - factor))) : 0;
    const margin = clamp(.28 / Math.sqrt(1 + totalWeight / 3) + .13 * disagreement, .13, .5);
    estimate[key] = [
      Math.round(Math.max(0, quantile(values,.1) * (1-margin))),
      Math.round(quantile(values,.9) * (1+margin))
    ];
    if (key === 'reach') forecast.method.reachAdjustment = totalWeight ? factor : forecast.method.impressionAdjustment;
    if (key === 'impressions') forecast.method.impressionAdjustment = factor;
  }
  estimate.reach = estimate.reach.map((value,index) => Math.min(value,estimate.impressions[index]));
  const insight = draft.goal === 'impressions'
    ? 'Try a second version with a more specific opening line and compare its impression range.'
    : draft.goal === 'leads' ? 'Compare a direct invitation with a lower-commitment next step for readers who are still exploring.' : '';
  return {estimate, uncalibrated:forecast.uncalibrated, method:{...forecast.method, calibrationCounts}, insight, calibration:entries.length};
}
