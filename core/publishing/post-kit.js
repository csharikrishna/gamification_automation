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

const BRANDING_FILE = process.env.BRANDING_FILE || path.resolve(__dirname, '../../config/branding.json');

function loadBranding(file = BRANDING_FILE) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return {}; }
}

const tag = (t) => '#' + String(t).replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '').toLowerCase();
const uniq = (a) => [...new Set(a.filter(t => t && t.length > 2))];
// Gemini sometimes puts hashtags into the description; keep the prose, drop the tags
const stripTags = (s) => String(s || '').replace(/(^|\s)#[\p{L}\p{N}_]+/gu, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');

function buildPostKit({ id, plan, policy = {}, branding = loadBranding() }) {
  const c = plan.concept;
  const r = plan.record;
  const m = c.meta || {};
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
  const ytTags = uniq(['#shorts', ...ideaTags.slice(0, 4), ...(b.always || []).map(tag), ...(b.youtube || []).map(tag)]).slice(0, 8);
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
  const igTags = uniq([...ideaTags.slice(0, 3), ...(b.always || []).map(tag), ...(b.instagram || []).map(tag)]).slice(0, 5);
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
    `VIDEO ${kit.id}  (watch score ${kit.watchScore}/100${kit.realPeople ? ', names real people' : ''})`,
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
    `COVER: frame at ${kit.coverFrameSeconds}s (also saved as ${kit.id}.jpg)`,
    `RESULT (spoiler, don't post): ${kit.result.winner} wins`
  ].join('\n\n').replace(/\n{3,}/g, '\n\n') + '\n';
}

module.exports = { buildPostKit, postKitText, loadBranding, stripTags };
