// Latest videos for /links/ ("Latest on YouTube"). Reads the channel's public
// RSS feed so the page stays current without anyone editing it. Netlify's CDN
// keeps one copy for an hour, so YouTube is asked at most about once an hour.
const CHANNEL = 'UCCV-Mbi06XlO1PgxiY_Wvww'; // Anthony Urmetz, @anthonyurmetz

const decode = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function parseFeed(xml, max = 6) {
  const out = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    const id = (e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
    const title = (e.match(/<title>([\s\S]*?)<\/title>/) || [])[1];
    const published = (e.match(/<published>([^<]+)<\/published>/) || [])[1];
    if (!id || !title || !/^[A-Za-z0-9_-]{6,20}$/.test(id)) continue;
    out.push({ id, title: decode(title.trim()), published: published || null });
    if (out.length >= max) break;
  }
  return out;
}

export default async () => {
  try {
    const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`, {
      headers: { 'user-agent': 'eliteartistsociety.com links page' },
    });
    if (!r.ok) throw new Error('feed ' + r.status);
    const videos = parseFeed(await r.text());
    if (!videos.length) throw new Error('empty feed');
    return new Response(JSON.stringify({ videos }), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'public, max-age=300',
        'netlify-cdn-cache-control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    });
  } catch (e) {
    // The page keeps the list it was published with when this fails.
    return new Response(JSON.stringify({ videos: [], error: String(e.message || e) }), {
      status: 502,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
};

export const config = { path: '/api/youtube' };
