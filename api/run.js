import { runCode } from '../server/runCode.mjs';

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
    const { code, lang, stdin } = req.body ?? {};
    if (typeof code !== 'string' || !code.trim() || typeof lang !== 'string') {
        return res.status(400).json({ error: 'Bad request' });
    }
    if (code.length > 50_000) return res.status(413).json({ error: 'Code is too long' });
    try {
        const { status, body } = await runCode({
            code,
            lang,
            stdin: typeof stdin === 'string' ? stdin.slice(0, 10_000) : '',
        });
        return res.status(status).json(body);
    } catch (e) {
        return res.status(502).json({ error: `Execution service unavailable: ${e.message}` });
    }
}