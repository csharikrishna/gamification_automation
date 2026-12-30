// Post kit: everything a posting automation needs for one video, per platform, ready to paste.
//
// Built by the worker from the game's plan (idea text, teams, result, series) plus
// config/branding.json (channel name, always-on hashtags) and config/content-policy.json
// (disclaimers). Game-independent: any game whose producer returns { concept.meta, record } works.
//
//   youtube    title (≤100, one #shorts), description, tags (≤450 chars), pinned comment, category, flags
//   instagram  caption (3–5 hashtags, no #shorts), first comment
//   shared     hook question, team names, the spoiler-safe result, watch score, suggested cover time
//
// Text never reveals the winner: viewers must watch to find out. The result is in `result` for
// your automation (e.g. to post a follow-up), never in the post text.

const fs = require('fs');
const path = require('path');
const {createCopy,MODE_RULES}=require('./publishing-direction');
const {GameRegistry}=require('../engine/registry');

const BRANDING_FILE = process.env.BRANDING_FILE || path.resolve(__dirname, '../../config/branding.json');

function loadBranding(file = BRANDING_FILE) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return {}; }
}

const tag = (t) => '#' + String(t).replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '').toLowerCase();
const uniq = (a) => [...new Set(a.filter(t => t && t.length > 2))];
// Gemini sometimes puts hashtags into the description; keep the prose, drop the tags
const stripTags = (s) => String(s || '').replace(/(^|\s)#[\p{L}\p{N}_]+/gu, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');

function buildPostKit({ id, plan, policy = {}, branding = loadBranding(), trend=null, audio=null }) {
  const c = plan.concept;
  const r = plan.record;
  const generated=c.publishingDirection?createCopy({left:{name:r.left.name,count:r.left.start},right:{name:r.right.name,count:r.right.start},mode:'race',rule:'Gates add or multiply actual marbles. First team through every gate wins.',direction:c.publishingDirection,trend}):null;
  const m = generated || c.meta || {};
  const b = branding.hashtags || {};
  const channel = branding.channelName || '';
  const handle = branding.channelHandle || '';

  const ideaTags = (m.hashtags || []).map(tag).filter(t => t !== '#shorts');
  const story = stripTags(m.description);
  // The question, without trailing pointing emoji (we add our own where the layout needs one)
  const question = String(m.pinnedComment || '').replace(/(?:\s|👇|⬇️?)+$/u, '').trim() || `${r.left.name} or ${r.right.name}?`;
  const series = r.series ? `Rematch #${r.series.meeting} · series so far ${r.left.name} ${r.series.left}–${r.series.right} ${r.right.name}` : '';
  const disclaimer = [r.realPeople ? policy.disclaimerRealPeople : '', policy.disclaimerAlways].filter(Boolean).join(' ');
  const follow = branding.followLine || (handle ? `Follow ${handle} for a new race every day.` : 'Follow for a new race every day.');

  // YouTube: #shorts once in the title; the first 3 hashtags in the description show above the title
  const ytTags = uniq(['#shorts', ...ideaTags.slice(0, 5), ...(b.always || []).map(tag), ...(b.youtube || []).map(tag)]).slice(0, 8);
  const ytTitle = clip(String(m.youtubeTitle || c.title).replace(/#shorts/ig, '').replace(/\s+/g, ' ').trim(), 90) + ' #shorts';
  const ytDescription = [
    story,
    series,
    `👇 ${question}`,
    follow,
    disclaimer,
    ytTags.join(' ')
  ].filter(Boolean).join('\n\n').slice(0, 4900);
  const keywordTags = [];
  for (const t of uniq([r.left.name, r.right.name, ...ideaTags.map(x => x.slice(1)), ...(b.keywords || []), 'marble race', 'physics simulation', 'satisfying'].map(x => String(x).toLowerCase()))) {
    if ([...keywordTags, t].join(',').length > 450) break;
    keywordTags.push(t);
  }

  // Instagram: 3–5 focused hashtags read better than a wall; no #shorts
  const igTags = uniq([...ideaTags.slice(0, generated||m.publishing?5:3), ...(b.always || []).map(tag), ...(b.instagram || []).map(tag)]).slice(0, 5);
  const igCaption = [
    clip(story || c.title, 300),
    series,
    `${question} 👇`,
    follow,
    igTags.join(' ')
  ].filter(Boolean).join('\n\n').slice(0, 2100);

  return {
    id,
    game: plan.record.game,
    channel: { name: channel, handle },
    hook: c.title,
    question,
    teams: { left: r.left.name, right: r.right.name },
    series: r.series || null,
    realPeople: !!r.realPeople,
    watchScore: r.watchScore,
    attention:{score:r.watchScore??null,method:'simulation_watch_score',leadChanges:r.leadChanges??null,finishSeconds:r.finishTime??null,actualRetention:null},
    publishing:generated?.publishing||{captionStyle:'manual_or_legacy',trendStatus:'not_verified',trendEvidence:[]},
    metadataSource:generated?(c.source==='gemini'?'gemini_directed':'procedural'):'manual_or_legacy',audio,
    durationSeconds: plan.config.durationSeconds,
    coverFrameSeconds: 0.6,          // the opening VS/question card: use as the Reels cover / thumbnail frame
    youtube: {
      title: ytTitle,
      description: ytDescription,
      tags: keywordTags,
      hashtags: ytTags,
      pinnedComment: question,
      categoryId: '24',              // Entertainment
      madeForKids: false,
      containsSyntheticMedia: false  // an animated simulation, not realistic altered footage
    },
    instagram: {
      caption: igCaption,
      hashtags: igTags,
      firstComment: question
    },
    result: { winner: r.winner.name, side: r.winner.side, spoiler: true }
  };
}

// Plain-text version of the kit: handy for posting by hand or for automations that read text files
function postKitText(kit) {
  return [
    `VIDEO ${kit.id}  (watch score ${Number.isFinite(kit.watchScore)?kit.watchScore+'/100':'not measured'} (heuristic)${kit.realPeople ? ', names real people' : ''})`,
    '',
    '=== YOUTUBE SHORTS ===',
    `TITLE:\n${kit.youtube.title}`,
    `DESCRIPTION:\n${kit.youtube.description}`,
    `TAGS:\n${kit.youtube.tags.join(', ')}`,
    `PINNED COMMENT:\n${kit.youtube.pinnedComment}`,
    '',
    '=== INSTAGRAM REELS ===',
    `CAPTION:\n${kit.instagram.caption}`,
    `FIRST COMMENT:\n${kit.instagram.firstComment}`,
    '',
    `COVER: frame at ${kit.coverFrameSeconds}s (suggested frame)`,
    `RESULT (spoiler, don't post): ${kit.result.winner} wins`
  ].join('\n\n').replace(/\n{3,}/g, '\n\n') + '\n';
}

function buildMarblePostKit({id,evidence,direction,trend=null,metadataSource='procedural',branding=loadBranding(),policy={}}){
  const c=evidence.conceptSpec,teams=c.competitors,mode=evidence.experience==='factory_run'?'factory_run':c.mode;
  const left={name:teams[0].label||teams[0].id,count:teams[0].initialCount},right={name:teams[1].label||teams[1].id,count:teams[1].initialCount};
  const copy=createCopy({left,right,mode,rule:MODE_RULES[mode],direction,trend});
  const metrics=evidence.qualityReport?.metrics||{};
  const score=['outputDuration','firstPayoffSeconds','longestGapSeconds','marginRatio'].every(k=>Number.isFinite(metrics[k]))?GameRegistry.getProductionModule('marble_lab','candidate-selector').scoreCandidate(evidence.qualityReport):null;
  const winner=teams.find(t=>t.id===evidence.result.winnerId);
  if(!winner)throw new Error('Publishing metadata requires verified winner');
  const kit=buildPostKit({id,plan:{concept:{title:c.openingHook.headline,meta:copy},record:{game:'marble_lab',left,right,
    watchScore:score,realPeople:false,winner:{name:winner.label||winner.id,side:winner.id}},config:{durationSeconds:evidence.frameCount/evidence.fps}},policy,branding});
  kit.publishing=copy.publishing;kit.metadataSource=metadataSource;
  kit.attention={score,method:'simulation_candidate_heuristic',firstPayoffSeconds:metrics.firstPayoffSeconds??null,
    longestGapSeconds:metrics.longestGapSeconds??null,marginRatio:metrics.marginRatio??null,leadChanges:metrics.leadChanges??null,actualRetention:null};
  // Posting software seeks in encoded video time, not simulation time.
  kit.coverFrameSeconds=Number.isFinite(evidence.cover?.videoTime)?evidence.cover.videoTime:
    Number.isFinite(evidence.timeline?.coverFrameVideoSeconds)?evidence.timeline.coverFrameVideoSeconds:
    Number.isFinite(evidence.timeline?.coverFrameSeconds)?evidence.timeline.coverFrameSeconds:.6;
  if(evidence.cover)kit.cover={file:evidence.cover.file,frameIndex:evidence.cover.frameIndex,
    videoTime:evidence.cover.videoTime,sha256:evidence.cover.sha256,selectionPolicy:evidence.cover.selectionPolicy||null};
  kit.creativeIdentity={sourceCommit:evidence.source?.commit??null,mode:c.mode,experience:evidence.experience||'arena',
    seed:c.seed,openingHook:c.openingHook?.style??null,storyVersion:metrics.story?.version??null,
    coverPolicy:evidence.cover?.selectionPolicy??evidence.timeline?.coverPolicy??null};
  kit.audio={...(evidence.audioDirection||{musicPolicy:evidence.musicPolicy||'unknown'}),integratedLufs:evidence.validation?.loudnessLufs??null,truePeakDbtp:evidence.validation?.truePeakDbtp??null};
  return kit;
}
// Adds the permanent identity to a finished kit. kit.id becomes the video ID,
// so the batch index, the register and Omnipost all use one key. The reference
// line at the end of the post text is the fallback join after a platform
// re-encodes the file and drops its container tags.
function referenceLine(videoId){return 'Ref '+videoId;}
function withVideoIdentity(kit,{videoId,genre,contentFingerprint,batch=null}){
  if(!/^BP-/.test(videoId||''))throw new Error('Invalid video ID for post kit');
  const ref=referenceLine(videoId);
  const append=(text,limit)=>{const t=String(text||'');return t.includes(ref)?t:(t.slice(0,limit-ref.length-2)+'\n\n'+ref).trim();};
  const out={...kit,id:videoId,videoId,genre,contentFingerprint,batch,
    review:{audio:'PENDING_HUMAN_REVIEW',authority:'video-register'}};
  out.youtube={...kit.youtube,description:append(kit.youtube.description,4900)};
  out.instagram={...kit.instagram,caption:append(kit.instagram.caption,2100)};
  return out;
}
module.exports = { buildPostKit, buildMarblePostKit, postKitText, loadBranding, stripTags, withVideoIdentity, referenceLine };
