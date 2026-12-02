export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate');

  const candidateUrls = req.query.url
    ? [req.query.url]
    : ['https://fikstur.tvf.org.tr/Takvim', 'https://fikstur.tvf.org.tr/'];

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    let rawText = '';
    let activeUrl = candidateUrls[0];
    let lastStatus = 404;

    for (const url of candidateUrls) {
      activeUrl = url;
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/json'
        }
      });
      lastStatus = response.status;
      if (response.ok) {
        rawText = await response.text();
        break;
      }
    }

    if (!rawText) {
      return res.status(200).json({
        error: `TVF fikstür sayfasına ulaşılamadı (HTTP ${lastStatus})`,
        matches: []
      });
    }

    if (rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
      const parsed = JSON.parse(rawText);
      const list = Array.isArray(parsed) ? parsed : (parsed.matches || parsed.data || []);
      return res.status(200).json({ source: activeUrl, matches: list });
    }

    const matches = [];
    const seenKeys = new Set();

    const blocks = [
      ...Array.from(rawText.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)).map(m => m[1]),
      ...Array.from(rawText.matchAll(/<(?:div|li|article)[^>]*>([\s\S]*?)<\/(?:div|li|article)>/gi)).map(m => m[1])
    ];

    let idx = 0;

    for (const blockHtml of blocks) {
      const plainText = blockHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (!plainText || plainText.length > 420) continue;
      if (!/eczac[ıi]ba[şs][ıi]/i.test(plainText)) continue;

      const dateMatch = plainText.match(/(\d{2})[./](\d{2})[./](\d{4})/);
      const timeMatch = plainText.match(/(\d{2}):(\d{2})/);
      if (!dateMatch) continue;

      const [, day, month, year] = dateMatch;
      const hour = timeMatch ? timeMatch[1] : '17';
      const minute = timeMatch ? timeMatch[2] : '00';
      const endHour = String(Math.min(23, Number(hour) + 2)).padStart(2, '0');

      const startIso = `${year}-${month}-${day}T${hour}:${minute}:00`;
      const endIso = `${year}-${month}-${day}T${endHour}:${minute}:00`;

      const vsMatch = plainText.match(/([A-ZÇĞİÖŞÜa-zçğıöşü0-9.\s-]+?)\s+(?:vs\.?|–|-)\s+([A-ZÇĞİÖŞÜa-zçğıöşü0-9.\s-]+)/i);
      const titleText = vsMatch
        ? `🏆 [TVF] ${vsMatch[1].trim()} vs ${vsMatch[2].trim()}`
        : `🏆 [TVF] ${plainText.slice(0, 75)}`;

      const dedupeKey = `${startIso}|${titleText.toLowerCase()}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const isYouth = /gen[çc]|altyap[ıi]|y[ıi]ld[ıi]z|k[üu][çc][üu]k|2\.\s*lig/i.test(plainText);
      const isHome = /kartal|eczac[ıi]ba[şs][ıi]\s*spor\s*salonu/i.test(plainText);

      matches.push({
        id: `tvf-live-${year}${month}${day}-${idx++}`,
        title: titleText,
        start: startIso,
        end: endIso,
        court: isYouth ? 'training-court' : 'main-court',
        team: isYouth ? 'altyapi' : 'a-takimi',
        venue: isHome ? 'Kartal / Eczacıbaşı Spor Salonu' : 'TVF Fikstür'
      });
    }

    return res.status(200).json({
      source: activeUrl,
      count: matches.length,
      matches
    });
  } catch (err) {
    return res.status(200).json({
      error: err?.name === 'AbortError'
        ? 'TVF sunucusu zaman aşımına uğradı'
        : (err?.message || 'TVF fikstürü çekilirken erişim hatası oluştu'),
      matches: []
    });
  } finally {
    clearTimeout(timeoutId);
  }
}