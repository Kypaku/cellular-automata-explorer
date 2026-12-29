// Summaries of papers for public/papers.html, by the id of the paper in papers-data.ts.
// Written in our own words from the full texts; a paper that we could not read in full gets none.
export interface PaperSummary {
  question: string
  method: string
  result: string
  /** What the paper leaves open, or what it does not claim. */
  open: string
}

export const SUMMARIES: Record<string, PaperSummary> = {
  'wolfram-1984': {
    question: 'Do one-dimensional cellular automata show endless kinds of behavior, or only a few?',
    method: 'Wolfram ran many rules from random rows and compared the pictures. The main sample is all 32 symmetric totalistic rules with two colors and five cells that keep an empty row empty. He then measured how random the rows remain and how far a changed cell spreads.',
    result: 'Every rule he tried seemed to fit one of four classes: the row becomes uniform; separate stable or repeating structures remain; the pattern is chaotic; or localized structures appear, some of which move and live long. Class 4 was rare, 6–7% in the larger families. Its main example, code 20, dies out from about 93% of small starts and otherwise leaves structures that persist, a few of them moving.',
    open: 'The classes were judged by eye, and the paper calls many of its results tentative. That class 4 rules can compute anything is a conjecture here. Wolfram also considered two colors and three cells too simple for that; Cook’s 2004 proof for rule 110 showed otherwise.',
  },
  'cook-2004': {
    question: 'Can rule 110, with only two colors and three cells, carry out any computation?',
    method: 'Cook did not design a new rule. He studied the gliders that rule 110 forms by itself and looked for collisions that could be put to use. The proof is a chain: any Turing machine can be imitated by a tag system, which edits a string by a fixed table; that by a simpler cyclic tag system; and that by gliders of rule 110. Standing gliders hold the data, moving ones bring new data, and the distances between them encode the symbols.',
    result: 'Rule 110 is universal. It follows that no algorithm can decide for every prepared start whether the pattern will ever become periodic, or whether a certain glider will ever appear. The paper also gives very small Turing machines that are universal because they imitate rule 110.',
    open: 'The proof needs an infinitely long row, with a precisely placed program in the middle and repeating patterns on both sides. It does not say that a random row computes anything. Nor does it ask how fast such a computer is; Neary and Woods took that up in 2006.',
  },
  'hudcova-mikolov-2021': {
    question: 'Can complex rules be found by a number instead of by looking at pictures?',
    method: 'On a ring of cells every run finally repeats. The authors count the steps before that, average them over random starts, and watch how the average grows with the ring. The curve is then matched to one of five kinds: bounded, logarithmic, linear, polynomial or exponential.',
    result: 'Of the 88 different elementary rules, 27 were bounded, 39 logarithmic, 8 linear and 6 exponential; the other 8 formed two special groups. Orderly rules fell into the first two kinds and chaotic ones into the last. Rule 110 was linear, as were the Game of Life and three-color code 1635, measured on rings of up to 400 cells. Most other three-color rules that Wolfram had listed as possibly complex were logarithmic. The method also separated order from chaos in random Boolean networks, and was tried on Turing machines.',
    open: 'Linear growth does not prove complexity: class 2 rules such as 184 have it too, while rule 54, often seen as complex, came out exponential. The authors warn that on larger rings a linear rule may turn out to be logarithmic or exponential.',
  },
}
