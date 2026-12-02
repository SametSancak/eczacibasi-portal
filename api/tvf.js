export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate');

  const targetUrl = req.query.url || 'https://tvf.org.tr/fikstur/';
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(targetUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/json'
      }
    });

    if (!response.ok) {
      return res.status(200).json({
        error: `TVF sunucusu şu an yanıt vermedi (HTTP ${response.status})`,
        matches: []
      });
    }

    const rawText = await response.text();

    if (rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
      const parsed = JSON.parse(rawText);
      const list = Array.isArray(parsed) ? parsed : (parsed.matches || parsed.data || []);
      return res.status(200).json({ source: targetUrl, matches: list });
    }

    const matches = [];
    const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let rowMatch;
    let idx = 0;

    while ((rowMatch = rowRegex.exec(rawText)) !== null) {
      const rowHtml = rowMatch[1];
      const plainText = rowHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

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

      const cells = Array.from(rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi))
        .map(m => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
        .filter(Boolean);

      const teamCells = cells.filter(
        c => !/^\d{2}[./]\d{2}[./]\d{4}$/.test(c) && !/^\d{2}:\d{2}$/.test(c) && c.length > 2
      );
      const titleText = teamCells.length >= 2
        ? `🏆 [TVF] ${teamCells[0]} vs ${teamCells[1]}`
        : `🏆 [TVF] ${plainText.slice(0, 70)}`;

      const isYouth = /gen[çc]|altyap[ıi]|y[ıi]ld[ıi]z|k[üu][çc][üu]k|2\.\s*lig/i.test(plainText);
      const isHome = /kartal|eczac[ıi]ba[şs][ıi]\s*spor\s*salonu/i.test(plainText);

      matches.push({
        id: `tvf-live-${year}${month}${day}-${idx++}`,
        title: titleText,
        start: startIso,
        end: endIso,
        court: isYouth ? 'training-court' : 'main-court',
        team: isYouth ? 'altyapi' : 'a-takimi',
        venue: isHome ? 'Kartal / Eczacıbaşı Spor Salonu' : (teamCells[2] || 'TVF Fikstür')
      });
    }

    return res.status(200).json({
      source: targetUrl,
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