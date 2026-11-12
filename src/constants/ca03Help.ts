/** Labels and hints of the 0.3 panels. */
export interface Ca03HelpEntry {
  label: string
  tip: string
  help: string
}

export const CA03_HELP = {
  preimages: {
    label: 'Preimages',
    tip: 'How many ring states map onto the current row in one step, with examples.',
    help: 'The tool counts every configuration of the same-length ring that reaches your current row in a single step, and lists a few of them. A count of zero means this row can never arise on a ring of this size — it can only be the starting row. A reversible rule always gives exactly one preimage. Limitation: only same-length ring states are searched, so the numbers on a strip or a different ring size will differ.',
  },
  gardenRing: {
    label: 'Garden of Eden (ring)',
    tip: 'The shortest row with no predecessor on a ring of its own length.',
    help: 'Rows are tested from short to long, and the first one lacking a predecessor on a same-size ring is reported. In a closed world of that size it never arises after the first step, whatever the starting state. Limitation: this is about rings only — on the infinite strip, or another ring size, the row may well have a predecessor.',
  },
  orphan: {
    label: 'Orphan',
    tip: 'The shortest block that can never appear on the infinite strip.',
    help: 'An orphan is the shortest block that cannot occur at any moment on an infinite strip, whatever the starting state. You will only ever see it in the starting row itself. If the rule is surjective, orphans do not exist. Limitation: the answer is about the infinite strip; on a finite ring there can be even more unreachable rows.',
  },
  surjective: {
    label: 'Surjectivity',
    tip: 'A de Bruijn graph check of whether every row is reachable.',
    help: 'A de Bruijn graph is used to test whether every row has a predecessor; if so, the rule is surjective and nothing is unreachable on the infinite strip. A surjective but non-reversible rule gives some rows several preimages. Limitation: this describes the infinite strip — on a particular ring size some rows may still be unreachable.',
  },
  injective: {
    label: 'Reversibility',
    tip: 'Every row has exactly one predecessor, so the rule is reversible.',
    help: "A rule is reversible when every row has exactly one predecessor, so the evolution can be run backwards without loss. No information is ever destroyed, and past states are recovered exactly. Limitation: this is a property of the rule as a whole, not of the current row — for that row's predecessor, see Preimages.",
  },
  basins: {
    label: 'Attractor basins',
    tip: 'Cycles on a small ring and how many states drain into each.',
    help: 'A ring has finitely many states, so every run sooner or later falls into a repeating cycle — an attractor. For each cycle you see how many states drain into it and how many steps the path takes to reach it. Limitation: small rings only, up to about 4 million states (with two colours, a ring of length about 22).',
  },
  basinField: {
    label: 'Basin field',
    tip: 'A picture of a basin: the cycle as a ring, preimage trees as rays.',
    help: 'Each dot is a state; the attractor is drawn as a circle, with preimage trees branching outward like rays. The farther a dot sits from the circle, the more steps it takes to reach the cycle. Limitation: like the basin calculation, the picture is built for small worlds only.',
  },
  lambda: {
    label: "Langton's λ",
    tip: 'The share of transitions not into the quiescent state: 0 is frozen, around 1 − 1/k (0.5 for two colours) typically chaotic.',
    help: "λ is the fraction of the rule's transitions that lead anywhere but the quiescent state; for two colours and three cells, λ = number of 1-outputs / 8. Near zero a rule usually freezes, near 1 − 1/k (0.5 for two colours, 0.67 for three) it tends to look chaotic — every state is then equally common among the outputs, Langton's point of most disorder — and in between complex behaviour is most likely. Limitation: λ alone does not fix the behaviour — rules with the same λ can act differently.",
  },
  entropy: {
    label: 'Entropy',
    tip: "Shannon diversity of the row's symbols: 0 means a single symbol.",
    help: 'The Shannon entropy H = −Σ p·log₂p, with p the symbol frequencies of the row, says how mixed the values are. Zero means one symbol throughout; the maximum log₂k is reached when all k symbols are equally frequent. Limitation: it measures only the mix of symbols, not their order, so different rows can share the same value.',
  },
  divergence: {
    label: 'Copy divergence',
    tip: 'Two copies differing in one cell: how fast the difference spreads.',
    help: 'Two identical rows are set up, one cell is flipped in one copy, and both run side by side. The count of differing cells shows how sensitive the rule is: fast growth signals chaos, quick fading signals stability. Limitation: the outcome depends on the row and the cell you flip, so a single run is not a statistic.',
  },
  zParam: {
    label: 'Z-parameter',
    tip: "Wuensche's Z: the chance that the next cell of a preimage is forced, building left to right / right to left.",
    help: "Wuensche's Z (Complexity, 1999) is the probability that, while a preimage of a row is built cell by cell, the next unknown cell has exactly one possible value. Z_left is for building from left to right (the known cells are on the left, the cell sought is the rightmost of the neighbourhood), Z_right for the opposite way; Z is the larger of the two. Z = 1 means preimages are never ambiguous in that direction (typical of chaotic rules), low Z means many states share preimages and the dynamics converge (order). For two colours this is Wuensche's formula; for more colours it is the same count generalised here. Limitation: it is a static property of the rule table and only a rough guide to behaviour.",
  },
  equivClass: {
    label: 'Related rules',
    tip: "The rule's equivalence class under mirroring and colour complement.",
    help: 'Reflecting the rule left-to-right (mirror) and swapping the colours (complement) yields rules that behave the same up to those changes — up to four to a class. The list shows the whole class, so look-alike rules need not be compared twice. Limitation: the dynamics match only up to mirroring and inversion — with the same seed the pictures will differ.',
  },
  formula: {
    label: 'Rule as formula',
    tip: 'Define the rule by an expression such as l ^ (c | r) or (l+c+r) % 3.',
    help: 'Instead of the table, you type the rule as an expression over neighbourhood cells, for example l ^ (c | r) or (l+c+r) % 3, where l, c and r are the left, centre and right cells. Ordinary logical and arithmetic operators work, and the value produced is the new state. Limitation: the set of variables and functions is fixed, so not every expression is accepted.',
  },
  ruleTable: {
    label: 'Rule table',
    tip: 'Every input of the rule as a picture, with the cell it gives; click the cell to change it.',
    help: "Each entry shows one neighbourhood in the current colours and, under it, the cell the rule puts below its centre. The entries run in Wolfram's order, the largest input on the left, so an elementary rule reads 111, 110, … 000 and its outputs spell the rule number in binary. Click an output cell to step it to the next state, Shift+click to step back; the rule, its number and the link change at once. For a totalistic rule an entry stands for a neighbour sum and the picture is just one example with that sum. Limitation: the grid is drawn only for up to 256 entries and for rules that read one previous row.",
  },
  golly: {
    label: 'Golly import/export',
    tip: 'Exchange with Golly: the pattern as RLE, the rule as a W-number like W110.',
    help: "The current configuration is saved in Golly's format — the pattern as RLE and an elementary rule as a W-number such as W110 — and files of this kind can be loaded back. This lets you move patterns between tools and share them. Limitation: the W-number covers only elementary table rules 0–255; other rules cannot travel this way.",
  },
  seed: {
    label: 'Random seed',
    tip: 'Seed for the random initial row: same seed, same row.',
    help: 'The random starting row comes from a generator steered by a seed. Enter the same seed and you get exactly the same row — handy for repeating runs and sharing examples. Limitation: a seed guarantees repeatability, not uniqueness — different seeds can occasionally produce the same row.',
  },
  exportCsv: {
    label: 'Export CSV/JSON',
    tip: 'Save the evolution as CSV or JSON.',
    help: 'Saves the evolution — the sequence of rows — as a CSV file for spreadsheets or JSON for programs. You can then chart and process the data anywhere you like. Limitation: with very long evolutions the file can get large.',
  },
  passportSummary: {
    label: 'In short',
    tip: 'A sentence or two put together only from the numbers on this card.',
    help: 'Each clause comes from a number on the card: surjective or reversible from the de Bruijn graph check, left- or right-permutive when every change of that outer cell changes the output, an ignored outer cell when no change does, symmetry and equivalent rules from the class, the Wolfram class from the gallery. Nothing is read off the picture. Limitation: a number that was not computed (the table is too large) leaves its clause out, so a short description does not mean the rule lacks those properties.',
  },
  passportClass: {
    label: 'Equivalence class',
    tip: 'Rules equal to this one up to mirroring and swapping colours; the smallest number is canonical.',
    help: "Mirroring reads the neighbourhood right to left, f(x1..xn) → f(xn..x1); the complement swaps the symbols i ↔ k−1−i in the inputs and in the output (with two colours, black and white). Together they give one, two or four rules, listed by rule number; the smallest is the canonical representative, as in the 88 classes of elementary rules. Limitation: with three or more colours, other renamings of the symbols are not part of this class — the canonical form under all of them is under Rule metrics.",
  },
  wolframClass: {
    label: 'Wolfram class',
    tip: 'The behaviour class from the famous-rules gallery, when this rule or an equivalent one is listed there.',
    help: 'Wolfram sorted rules into four classes: 1 uniform, 2 periodic, 3 chaotic, 4 complex. The class is not computed here; it is read from the famous-rules gallery, and a mirrored or complemented rule shares the class of its original. Limitation: only gallery rules have a class — for any other rule the card says so instead of guessing.',
  },
  ruleTags: {
    label: 'Tags',
    tip: 'Tags saved for this exact rule in your library.',
    help: 'The tags come from the Tags & analysis tab: the ones you set by hand and those the batch analysis writes (Dead, Periodic, Chaotic, Complex and others). The card only shows them; tag the rule in that tab. Limitation: tags belong to the exact rule — an equivalent rule from the class keeps its own tags, or none.',
  },
  ensemble: {
    label: 'Ensemble',
    tip: 'Many random starting rows instead of one: averages and spread at every step.',
    help: 'The rule is run from many random rows drawn from one seeded generator, and every number is averaged over the runs at each step; σ is the standard deviation between runs. The same seed and sizes always give the same numbers, so a result can be repeated and compared. Limitation: the rows are random rings of one width — a single cell, a hand-made seed or another width can behave differently.',
  },
  ensembleShares: {
    label: 'State shares',
    tip: 'The average share of cells in each state at every step, with the spread between runs.',
    help: 'For every step the share of cells in each state is averaged over the runs; the band shows one standard deviation between runs. A flat line means the rule keeps that density, a line running to 0 or 1 means a state dies out or takes over. Limitation: shares say nothing about where the cells are — stripes and noise can have the same shares.',
  },
  ensembleEntropy: {
    label: 'Mean row entropy',
    tip: 'Shannon entropy of the row, averaged over the runs, step by step.',
    help: 'The Shannon entropy H = −Σ p·log₂p of the symbol frequencies of each row is averaged over the runs. It falls when one state crowds out the others and stays near log₂k while all states remain equally common. Limitation: it sees only the mix of symbols, not their order, so an ordered and a random row can score the same.',
  },
  ensembleDamage: {
    label: 'Damage spreading',
    tip: 'Each run is paired with a copy that differs in one cell: how many cells differ and how wide the difference is.',
    help: 'Every random row is run next to a copy with one cell changed. One curve is the average number of cells that differ (the Hamming distance); the other is the width of the damage, from the leftmost to the rightmost differing cell. The front speed is the slope of the width (cells per step, at most the neighbourhood size minus 1), and the log₂ slope is the growth rate of the Hamming distance; both are fitted up to the dashed line, where the damage could wrap around the ring. Limitation: for an additive rule such as rule 90 the width grows steadily by 2 while the Hamming distance jumps up and down, so read the two together.',
  },
} satisfies Record<string, Ca03HelpEntry>

export type Ca03HelpTopic = keyof typeof CA03_HELP
