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
  'culik-yu-1988': {
    question: 'Can a computer program sort every cellular automaton into the right class?',
    method: 'Wolfram had described the classes in words, so the authors first give exact definitions. These look only at rows with finitely many filled cells: in class 1 every such row dies out, in class 2 every such row ends in a repeating pattern, in class 3 one can always decide whether one given row will turn into another, and class 4 takes in everything. Then they build automata that check the work of a Turing machine, so that the class depends on whether the machine ever stops.',
    result: 'No program can do it. Whether an automaton is in class 1, 2 or 3 is undecidable, and so is the choice between class 1 and class 2 alone. A class 1 automaton can also take an enormously long time to die out. An automaton that can compute anything is never in class 3.',
    open: 'The result rules out one method for all automata; a single rule may still be easy to classify. The formal classes are wider than Wolfram’s, though classes 1 and 2 agree with his for the two-color totalistic rules that read five cells. For two of those rules, codes 20 and 52, the authors could not tell whether they belong to class 3.',
  },
  'li-packard-1990': {
    question: 'If you change one entry in the table of a rule, does its behavior stay the same?',
    method: 'The authors take the 88 distinct elementary rules and treat two rules as neighbors when their tables differ in one entry. They sort the rules into five classes by what happens from typical random rows: null (everything becomes uniform), fixed point, periodic, locally chaotic and chaotic. Then they count how often neighbors share a class.',
    result: 'Rules of one class cluster together: a neighbor is in the same class with a probability of about 0.3 to 0.5. Direct steps between very different classes, such as null and chaotic, are rare. Two entries of the table, the results for 000 and for 111, already say much about the type of behavior. Three rules are locally chaotic: 26, 73 and 154.',
    open: 'The borders are not sharp. Rules 54 and 110, often called class 4, are simply counted as chaotic here, and the authors say that such cases are ambiguous. That larger families of rules are arranged in the same way is only their guess.',
  },
  'martinez-2013': {
    question: 'Many authors have sorted the 88 elementary rules. Do their classes agree?',
    method: 'Martínez puts about 17 classifications from 1984 to 2013 side by side with one of his own. His uses memory: each cell remembers its last few states, and the rule is applied to their majority, minority or parity. A rule is called strong, moderate or weak depending on what memory does to its class.',
    result: 'With memory, 39 rules are strong, 34 moderate and 15 weak. All four rules listed in Wolfram’s class IV (41, 54, 106 and 110) are strong. Memory can bring out complex behavior in 44 rules, but in none of the weak ones. Five rules (22, 54, 130, 146 and 152) can reach every class. The lists also show how authors differ: rule 54 is in class IV of Wolfram’s scheme, but in class 3 of another scheme that uses the same four numbers.',
    open: 'The note compares and does not judge which classification is right. It is mostly lists of rules, with few explanations, and it covers only the elementary rules.',
  },
  'wuensche-1999': {
    question: 'Can a program pick out rules with gliders, so that nobody has to look at thousands of pictures?',
    method: 'Wuensche takes two-color rules that read five, six or seven cells and runs them on a ring of 150 cells. At each step he counts how often each line of the rule table is used. The entropy of these counts is high when all lines are used about equally, and low when a few dominate. He then compares its average with how much it varies during the run.',
    result: 'Orderly rules have low entropy and little variation, chaotic rules high entropy and little variation. Rules with gliders stand out because their entropy keeps going up and down. This gives a practically unlimited supply of glider rules. The larger the neighborhood, the larger the share of chaotic rules. The same counts can also hide the regular background, so that only the gliders remain visible.',
    open: 'The borders between order, complexity and chaos were not fixed, and the share of each was not worked out. Strong variation can also come from walls between domains, not only from gliders. The size of the ring matters: on very large rings the variation averages out.',
  },
  'zenil-2013': {
    question: 'Do complex rules become more common when rules get more colors and wider neighborhoods?',
    method: 'Zenil compresses the diagram of each run, much as a ZIP program would. A diagram full of repetition shrinks a lot, an irregular one hardly at all. A rule counts as complex if at least one of its first 20 small starts, run for 50 steps, stays at more than half of its size. Two other measures, block entropy and an estimate based on very small programs, serve as a check.',
    result: 'The share of complex rules grows, fast at first and then more slowly. Among two-color totalistic rules it rises from 38% with three cells to 78% with fourteen. With three colors it is 48% for three cells and 81% in a sample for six. The other two measures show the same trend. Among the elementary rules the method picks out all rules of classes 3 and 4, and also 62, 73 and 94.',
    open: '“Complex” here means hard to compress, so chaos counts too; the figures do not tell how common class 4 is. The runs are short, and the larger families were only sampled. Zenil also notes that his exact version of the classes cannot be computed, only approximated.',
  },
  'vispoel-2023': {
    question: 'If one cell is changed, how does the change spread when a rule has more than two colors?',
    method: 'For two colors there was already a measure, the Lyapunov exponent: how fast the number of paths grows along which a change can travel. The authors extend it to any number of colors and count each kind of change separately, for example from 0 to 2 and from 2 to 0. They try it on three-color totalistic rules, with 150 cells and 75 steps, and on a model of a forest fire.',
    result: 'The examples follow Wolfram’s classes. In class I the change dies out, in class II it stays in a small area. In class III, as in code 420, all kinds of change spread evenly over a wide cone. In class IV the spread is slower and uneven: it may split into clusters, as in code 114, and one kind of change may dominate, as in code 63. The authors suggest using these two signs to tell class IV from class III, which is known to be hard.',
    open: 'The two signs are shown on a few chosen rules, not tested on all of them, and the paper gives no threshold for a program to use. For class IV rules the picture also depends on how long the run is.',
  },
  'rollier-2025': {
    question: 'Neural networks can name the class of a rule from its picture almost without error. Do they really look at the behavior?',
    method: 'Any picture of an elementary rule gives the rule away: read three cells and the one below, eight cases in all, and you have the table. The authors first show that a plain search of this kind classifies almost perfectly, and that a usual network also learns to name the exact rule. Then they build a much smaller network whose first layer sees only four cells at a time, too few for such a group, and train it on pictures that were mirrored, inverted or blurred.',
    result: 'The usual network named the exact rule in 99.85% of new pictures, a sign that it could take the shortcut. The small one, with fewer than 400 adjustable numbers, still found the right one of the five Li–Packard classes in 98% of the test pictures. It was much worse at naming the rule: 61%, even when equivalent rules counted as one.',
    open: 'Only elementary rules were tested. Use on rules with more colors or cells is the goal, but not yet shown. Chaotic pictures were relatively often taken for locally chaotic ones. The Li–Packard classes also have no separate place for class 4.',
  },
  'martinez-2012': {
    question: 'When two gliders meet, can both fly on unchanged, the way solitary waves in water do?',
    method: 'The authors list the gliders of rules 110 and 54 with their speeds and periods. Then they write first rows that set the gliders at exact distances, and look at what comes out of each collision.',
    result: 'In rule 110 they give 18 collisions of two gliders that both survive, and one run in which six gliders pass through one another. Rule 54 has no such collision of two gliders; it takes three or more, and the paper shows 14 cases, or 28 with their mirror images. They also add memory to rule 9: each cell uses the majority of its last four states. In that version gliders passed through each other from any random start they tried.',
    open: 'The collisions were found by experiment. They depend on exact timing: the same two gliders at another distance can destroy each other or turn into others. The list for rule 54 is not said to be complete. Such collisions already help to carry data in the computer built inside rule 110; for rule 54 their use in computing is only suggested.',
  },
  'sabrie-torma-2026': {
    question: 'What is left of rule 18 after a very long time?',
    method: 'The paper is a mathematical proof, not an experiment. Most of the pattern of rule 18 follows the simple rule 90. The exceptions are kinks: two filled cells with an even number of empty cells between them, or none. Kinks move about, are never created, and vanish in pairs when they meet. The authors compare three exact meanings of “what is left”: patterns that can occur at any late time, patterns that keep returning from typical starts, and patterns whose probability does not fade to zero.',
    result: 'For the second meaning they describe all patterns with at most two kinks. Every pattern with no kink or with one belongs to it; of those with two, all but a few exactly described types do. It follows that the three meanings give three different answers for rule 18. The authors also find an error in a published proof from 2003 that the kinks thin out to nothing.',
    open: 'So it is still not proved that kinks become ever rarer from a random start, let alone at the speed conjectured since 1983, that of random walkers that annihilate when they meet. Patterns with three or more kinks are not described; the authors suggest that studying them could help.',
  },
  'langton-1990': {
    question: 'Under what conditions can a system store, move and change information, as a computer must?',
    method: 'Langton uses one number, λ: the share of the rule table that does not lead to the quiet state. He raises it step by step, fills in the rest of the table at random, and watches the runs. The pictures come from rules with four colors that read five cells, on a ring of 128 cells. The measurements come from about 10,000 runs of two-dimensional rules with eight colors.',
    result: 'At low λ everything soon freezes or repeats, at high λ chaos sets in almost at once. In between, the time to settle grows sharply. In his example it is about ten steps at λ = 0.2, about 1,000 at 0.45 and about 12,000 at 0.5; after that the time to reach typical chaos gets shorter again. Moving structures and links between distant cells also appear in this zone. Langton compares it to the melting of a solid, puts class 4 there, and suggests that computing arises at this “edge of chaos.”',
    open: 'Langton himself calls the link between the edge and computing a conjecture. The change comes at a different λ in each series of rules, and often jumps from order to chaos without the zone in between. For small tables, such as those of the elementary rules, λ says little about behavior.',
  },
  'lei-2016': {
    question: 'Code 1599 is known for one kind of picture, an irregular branching tree. Can it draw anything else?',
    method: 'Earlier work mostly started it from a few cells on an empty row. Lei puts a short group of cells on a background, mostly a striped one such as 0110 repeated, tries many such first rows on a computer, and compares the pictures with those of elementary rules.',
    result: 'It can. Some starts give pictures like those of rules 4, 50, 54, 73 and 94, one group gives the nested triangles of rule 150, and others show a strip of disorder like that of rule 30. Changing a single cell of the first row can change the picture completely. Code 1599 is not alone in this: rule 94 can draw a nested pattern like that of rule 18.',
    open: 'The likeness was judged by eye. The paper does not check whether the new pictures last over very long runs, or explain why a given start leads to a given picture. A start that looks like rule 110 was looked for and not found. The old question, whether code 1599 always ends in repetition, stays open.',
  },
  'lindgren-nordahl-1990': {
    question: 'How few colors does a one-dimensional rule need to be able to compute anything?',
    method: 'The authors do not search among existing rules but design one. They start from a small universal Turing machine by Minsky with four symbols and seven states. Its tape becomes a row of standing cells, its head a small particle that flies along the row. Then they fill in the rule table so that every collision of the particle with a cell does what the machine would do.',
    result: 'Seven colors are enough for a rule that reads three cells, and four colors for one that reads five. Before this, the smallest known rule that reads three cells had 14 colors. By recoding they also get universal rules with three colors and nine cells, and with two colors and 17 cells. Part of the table remains free. When it was filled at random 500 times, 489 of the seven-color rules looked like class 4, but only 66 of the four-color ones.',
    open: 'These rules need a repeating background; on an empty row the authors needed nine and five colors. They do not claim that these numbers are the smallest, and mention rule 110 as a possible simpler case, which Cook’s proof later confirmed. They also stress that being universal says little about what a rule does from a random row.',
  },
  'neary-woods-2006': {
    question: 'Rule 110 can compute anything, but can it do so in reasonable time? And is there a shortcut for predicting it?',
    method: 'Cook’s proof is a chain of machines that imitate one another, and one link, the tag system, is exponentially slow. The authors replace it. Their new link is a Turing machine whose tape is a circle and whose head only ever moves clockwise. They show how a cyclic tag system imitates it directly; the last step, from there to rule 110, was already fast.',
    result: 'Every link is now fast: rule 110 imitates any Turing machine with a slowdown that grows only as a power of the running time, not exponentially. It follows that predicting one cell of rule 110 after a given number of steps is among the hardest problems that can be solved in polynomial time at all. So a real shortcut, one that gives the answer far sooner even with very many processors at work, is unlikely to exist. When the paper appeared, rule 110 was the simplest cellular automaton for which this was known. Cook’s very small universal Turing machines become fast as well.',
    open: 'That there is no real shortcut rests on a common assumption in computer science that nobody has proved. The result is about specially prepared first rows. It does not say how hard it is to predict a random one.',
  },
  'ollinger-richard-2009': {
    question: 'How few colors does a rule need to imitate every other one-dimensional cellular automaton?',
    method: 'This asks for more than being able to compute anything. The authors design a rule that reads three cells and whose particles fly over a checkerboard background. Groups of parallel particles stand for numbers. When they collide, two numbers are added and the answer is looked up in a table, which is itself carried by particles. Blocks that do this fit together like tiles and act as the cells of the imitated automaton.',
    result: 'Four colors are enough; the smallest such rule before had six. The proof is fairly simple because the background leaves only one possible outcome whenever two given particles meet, so that nothing has to be synchronized by hand.',
    open: 'The paper does not claim that four is the smallest possible number. It uses a slightly weaker definition, in which one state of the imitated automaton may be written in several ways. Whether this is really weaker than the usual definition was not known. Some entries of the rule table are never used, so the four-color rule is in fact a small family.',
  },
}
