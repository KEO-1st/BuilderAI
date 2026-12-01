// Minimal OpenAI-compatible server used only to verify BuilderAI's AI plumbing.
import http from 'node:http';

const concepts = {
  concepts: [0, 1, 2, 3, 4].map((i) => ({
    id: `angle-${i + 1}`,
    title: `Angle ${i + 1}`,
    logline: `A different take number ${i + 1}.`,
    hook: `Nobody reads the receipt twice.`,
    twist: `The receipt was the message.`,
    tone: ['deadpan', 'wonder', 'absurd', 'warm', 'tense'][i],
    visualStyle: 'flat cartoon',
    beats: Array.from({ length: 10 }, (_, k) => `Angle ${i + 1} line ${k + 1} about the receipt and the register.`),
  })),
};
const script = { title: 'The Receipt', lines: [
  'A cashier found a message printed inside a receipt roll.',
  'Tess worked the night shift at a store that never really closed.',
  'The register kept printing one line after the drawer was empty.',
  'She checked the lottery ticket first, then the total, then the paper.',
  'Every receipt ended with three words that were not a price.',
  'The manager said the machine had done that since the store opened.',
  'You see, the printer pulls its text from a roll of paper, not a screen.',
  'So anything typed into the old machine comes out with every sale.',
  'Tess typed a reply and the register printed it back an hour later.',
  'The store had been talking to itself for eleven years.',
] };
const plan = { scenes: script.lines.map((_, i) => ({
  line: i,
  environment: 'store',
  timeOfDay: 'night',
  shot: ['wide', 'medium', 'medium', 'closeup', 'closeup', 'medium', 'medium', 'medium', 'closeup', 'wide'][i],
  move: i === 3 ? 'push-in' : 'handheld',
  action: i === 1 ? 'walk' : i === 4 ? 'inspect' : 'talk',
  expression: i === 3 ? 'surprised' : 'neutral',
  actor: 'lead',
  prop: i === 3 ? 'receipt' : 'register',
})) };

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.url.endsWith('/models')) {
      return res.end(JSON.stringify({ data: [{ id: 'mock-model' }] }));
    }
    const json = body ? JSON.parse(body) : {};
    const sys = json.messages?.[0]?.content ?? '';
    const content = sys.includes('five') || sys.includes('5 objects') ? JSON.stringify(concepts)
      : sys.includes('storyboard director') ? JSON.stringify(plan)
      : JSON.stringify(script);
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
});
server.listen(11434, '127.0.0.1', () => console.log('mock ai on 11434'));
