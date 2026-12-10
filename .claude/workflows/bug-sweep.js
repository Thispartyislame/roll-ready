export const meta = {
  name: 'roll-ready-bug-sweep',
  description: 'Six area bug hunters sweep Roll Ready; a skeptical verifier checks each hunter\'s findings',
  phases: [{ title: 'Hunt', detail: 'one bug-hunter per area' }, { title: 'Verify', detail: 'bug-verifier tries to refute each finding' }],
}
const ROOT = (args && args.root) || '/home/user/roll-ready'
const ALL = ['bug-hunter-main', 'bug-hunter-data', 'bug-hunter-combat', 'bug-hunter-ui', 'bug-hunter-media', 'bug-hunter-web']
// args.hunters narrows the sweep, e.g. { hunters: ['bug-hunter-web', 'bug-hunter-ui'] }
const HUNTERS = (args && Array.isArray(args.hunters) && args.hunters.length) ? args.hunters.filter(h => ALL.includes(h)) : ALL
const FINDINGS = { type: 'object', properties: { findings: { type: 'array', items: { type: 'object', properties: {
  title: { type: 'string' }, file: { type: 'string' }, line: { type: 'integer' },
  what: { type: 'string' }, trigger: { type: 'string' }, guess_severity: { type: 'string', enum: ['high', 'medium', 'low'] } },
  required: ['title', 'file', 'line', 'what', 'trigger', 'guess_severity'] } } }, required: ['findings'] }
const VERDICTS = { type: 'object', properties: { verdicts: { type: 'array', items: { type: 'object', properties: {
  title: { type: 'string' }, file: { type: 'string' }, line: { type: 'integer' },
  confirmed: { type: 'boolean' }, reproduced: { type: 'boolean' }, reason: { type: 'string' },
  severity: { type: 'string', enum: ['high', 'medium', 'low'] }, fix: { type: 'string' } },
  required: ['title', 'file', 'line', 'confirmed', 'reproduced', 'reason', 'severity', 'fix'] } } }, required: ['verdicts'] }

// args.focus adds a note to every hunter's brief, e.g. 'iPad and iPhone (the web build)'.
const FOCUS = (args && typeof args.focus === 'string' && args.focus.trim()) ? `\n\nFocus this sweep especially on: ${args.focus.trim()}. Look at your area as it behaves there.` : ''
const role = n => `Your role is defined in ${ROOT}/.claude/agents/${n}.md. Read that file first and follow it exactly. The repository is ${ROOT} (an Electron app with a web build for iPad/iPhone; npm deps are installed; Playwright and xvfb-run are available, NODE_PATH=$(npm root -g)). Put any scratch scripts or data in a new folder under /tmp/roll-ready-sweep/. Never edit repo files and never delete anything.`

const results = await pipeline(HUNTERS,
  n => agent(`${role(n)}\n\nRun a bug sweep of your area now. Return every real defect you found (an empty list is fine).${FOCUS}`,
    { label: n, phase: 'Hunt', schema: FINDINGS }),
  (r, n) => {
    if (!r || !r.findings.length) { log(`${n}: no findings`); return { hunter: n, verdicts: [] } }
    log(`${n}: ${r.findings.length} findings → verifying`)
    return agent(`${role('bug-verifier')}\n\nThe ${n} agent reported these findings. Judge each one independently and return one verdict per finding, in the same order:\n\n${JSON.stringify(r.findings, null, 1)}`,
      { label: `verify:${n}`, phase: 'Verify', schema: VERDICTS }).then(v => ({ hunter: n, found: r.findings, verdicts: v ? v.verdicts : null }))
  })
return results.filter(Boolean)