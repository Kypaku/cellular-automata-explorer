// What public/papers.html says: papers on one-dimensional cellular automata, grouped by question.
// Every description was written from the text or the abstract of the paper itself; when you add one,
// do the same. scripts/papers-page.ts turns this file into the page and draws the pictures.
//
// `text` is HTML. A run becomes a link that opens the rule in the simulator; the first run of a paper
// with `picture: true` is also drawn on the page, from the same first row.

/** The first row: a reproducible random one, or `core` in the middle of the repeated `background`. */
export type FirstRow = { random: number } | { core: string; background: string }

export interface Run {
  label: string
  states: number
  mode: 'local' | 'totalistic'
  /** Cells read by the rule (default 3). */
  neighborhood?: number
  /** Rule number, or the rule as a digit string (index = value of the neighborhood) when the number is too large. */
  rule: number | string
  row: FirstRow
  picture?: true
  /** What the picture shows. */
  alt?: string
  caption?: string
}

export interface Paper {
  id: string
  title: string
  authors: string
  year: number
  /** Journal, volume and pages. */
  where: string
  doi?: string
  /** Where the full text can be read for free. */
  free?: string
  text: string
  runs?: Run[]
}

export interface Question {
  id: string
  title: string
  intro: string
  papers: Paper[]
}

const eca = (rule: number, random: number): Pick<Run, 'states' | 'mode' | 'rule' | 'row'> => ({ states: 2, mode: 'local', rule, row: { random } })
const k3 = (rule: number, random: number): Pick<Run, 'states' | 'mode' | 'rule' | 'row'> => ({ states: 3, mode: 'totalistic', rule, row: { random } })

/** Rule 3b469c0ee4f7fa96f93b4d32b09ed0e0 of Wuensche’s Figure 1: hexadecimal, the output for 1111111 first. */
const wuensche = [...'3b469c0ee4f7fa96f93b4d32b09ed0e0'].map((h) => parseInt(h, 16).toString(2).padStart(4, '0')).join('').split('').reverse().join('')

export const QUESTIONS: Question[] = [
  {
    id: 'classes',
    title: 'What are the classes?',
    intro: 'Wolfram sorted cellular automata by what they look like after a long time. These papers propose the classes, refine them and show where the idea reaches its limits.',
    papers: [
      {
        id: 'wolfram-1984',
        title: 'Universality and complexity in cellular automata',
        authors: 'Stephen Wolfram',
        year: 1984,
        where: 'Physica D 10, 1–35',
        doi: '10.1016/0167-2789(84)90245-8',
        free: 'https://content.wolfram.com/sw-publications/2020/07/universality-complexity-cellular-automata.pdf',
        text: `The source of the four classes. The class 4 example is totalistic code 20 with two colors and five cells: most
          starts die out, a few leave structures that persist or move. Wolfram conjectures that class 4 rules can compute anything.`,
        runs: [{ label: 'Run code 20', states: 2, mode: 'totalistic', neighborhood: 5, rule: 20, row: { random: 1 }, picture: true, alt: 'Blue triangles die out near the top; one narrow structure survives and drifts to the right', caption: 'Code 20: one structure survives and moves' }],
      },
      {
        id: 'culik-yu-1988',
        title: 'Undecidability of CA classification schemes',
        authors: 'Karel Culik II, Sheng Yu',
        year: 1988,
        where: 'Complex Systems 2, 177–190',
        free: 'https://content.wolfram.com/sites/13/2018/02/02-2-2.pdf',
        text: `No algorithm can decide for every cellular automaton which class it belongs to, not even between the two simplest classes.
          So every automatic classifier, ours included, can only give an estimate.`,
      },
      {
        id: 'li-packard-1990',
        title: 'The structure of the elementary cellular automata rule space',
        authors: 'Wentian Li, Norman Packard',
        year: 1990,
        where: 'Complex Systems 4, 281–297',
        free: 'https://content.wolfram.com/sites/13/2018/02/04-3-3.pdf',
        text: `Sorts the 88 distinct elementary rules into five classes and shows that rules of one class tend to be neighbors in the rule
          space. One of them has no counterpart in Wolfram’s scheme: in “locally chaotic” rules, such as 73, walls keep the disorder in separate compartments.`,
        runs: [{ label: 'Run rule 73', ...eca(73, 2), picture: true, alt: 'Vertical walls divide the row into strips, each with its own texture', caption: 'Rule 73: walls that never move' }],
      },
      {
        id: 'martinez-2013',
        title: 'A note on elementary cellular automata classification',
        authors: 'Genaro J. Martínez',
        year: 2013,
        where: 'Journal of Cellular Automata 8, 233–259',
        free: 'https://arxiv.org/abs/1306.5577',
        text: `Compares the published classifications of the elementary rules side by side and adds one based on rules with memory.
          In its table of Wolfram’s classes, class IV has four rules: 41, 54, 106 and 110. A quick way to see where the authors disagree.`,
        runs: [
          { label: 'Run rule 41', ...eca(41, 3) },
          { label: 'Run rule 106', ...eca(106, 4), picture: true, alt: 'Thin diagonal lines run across the diagram and meet', caption: 'Rule 106 from a random row' },
        ],
      },
      {
        id: 'vispoel-2022',
        title: 'Progress, gaps and obstacles in the classification of cellular automata',
        authors: 'Milan Vispoel, Aisling J. Daly, Jan M. Baetens',
        year: 2022,
        where: 'Physica D 432, 133074',
        doi: '10.1016/j.physd.2021.133074',
        text: `A review of classification methods, both those that read the rule table and those that look at the pattern.
          It finds that most schemes cover only the elementary rules, which leaves rules with more colors largely unsorted.`,
      },
    ],
  },
  {
    id: 'automatic',
    title: 'How to find the class automatically?',
    intro: 'There are too many rules to look at one by one. Each of these papers replaces the eye with something that can be measured.',
    papers: [
      {
        id: 'wuensche-1999',
        title: 'Classifying cellular automata automatically',
        authors: 'Andrew Wuensche',
        year: 1999,
        where: 'Complexity 4(3), 47–66',
        doi: '10.1002/(SICI)1099-0526(199901/02)4:3<47::AID-CPLX9>3.0.CO;2-V',
        free: 'https://users.sussex.ac.uk/~andywu/downloads/papers/cplex.pdf',
        text: `Measures how often each line of the rule table is used and how much the entropy of these counts varies over time. High variance
          points to rules with gliders, and the same counts can filter out the background. The rule here, which reads seven cells, is his first figure.`,
        runs: [{ label: 'Run the seven-cell rule', states: 2, mode: 'local', neighborhood: 7, rule: wuensche, row: { random: 5 }, picture: true, alt: 'Straight diagonal gliders cross white gaps between irregular blue patches', caption: 'Rule 3b469c0e…d0e0: straight gliders between irregular patches' }],
      },
      {
        id: 'zenil-2013',
        title: 'Asymptotic behaviour and ratios of complexity in cellular automata',
        authors: 'Hector Zenil',
        year: 2013,
        where: 'International Journal of Bifurcation and Chaos 23(9), 1350159',
        doi: '10.1142/S0218127413501599',
        free: 'https://arxiv.org/abs/1304.2816',
        text: `Compresses the diagrams: what shrinks little counts as complex. Of the 2,187 three-color totalistic rules, 1,059 do not compress well after
          50 steps, and the share grows with more colors and wider neighborhoods. The measure does not separate class 4 from chaos.
          It builds on <a href="https://arxiv.org/abs/0910.4042">an earlier paper</a> that found clusters close to Wolfram’s classes this way.`,
      },
      {
        id: 'vispoel-2023',
        title: 'Lyapunov exponents of multi-state cellular automata',
        authors: 'Milan Vispoel, Aisling J. Daly, Jan M. Baetens',
        year: 2023,
        where: 'Chaos 33, 043108',
        doi: '10.1063/5.0139849',
        free: 'https://biblio.ugent.be/publication/01GX89WVX0AZX14PKAKSVEGMWR/file/01GX8A2Y1KTMEBVBRTG1QRZDHE.pdf',
        text: `Changes one cell and follows how the difference spreads, separately for each pair of colors. The examples are three-color totalistic rules:
          420 is chaotic, 63, 114 and 231 stand for class IV. Code 136 is class III there, while we list it among the
          <a href="./class-4-candidates.html#code-136">class 4 candidates</a>.`,
        runs: [
          { label: 'Run code 231', ...k3(231, 6), picture: true, alt: 'Small white triangles over a fine blue and orange background', caption: 'Code 231, a class IV example of the paper' },
          { label: 'Run code 63', ...k3(63, 7) },
          { label: 'Run code 114', ...k3(114, 8) },
          { label: 'Run code 136', ...k3(136, 9) },
          { label: 'Run code 420', ...k3(420, 10) },
        ],
      },
      {
        id: 'rollier-2025',
        title: 'Convolutional neural networks for automated cellular automaton classification',
        authors: 'Michiel Rollier, Aisling J. Daly, Jan M. Baetens',
        year: 2025,
        where: 'Emergence, Complexity and Computation, 49–70',
        doi: '10.1007/978-3-031-81097-8_3',
        free: 'https://arxiv.org/abs/2409.02740',
        text: `Shows that earlier neural networks learned to recognize the rule itself instead of the behavior. The authors build a network that
          cannot take this shortcut, and it sorts the elementary rules into the five Li–Packard classes almost without error.`,
      },
    ],
  },
  {
    id: 'gliders',
    title: 'Gliders and other particles',
    intro: 'Small structures that travel over a regular background and collide. They are the reason why class 4 looks alive.',
    papers: [
      {
        id: 'boccara-1991',
        title: 'Particlelike structures and their interactions in spatiotemporal patterns generated by one-dimensional deterministic cellular-automaton rules',
        authors: 'N. Boccara, J. Nasser, M. Roger',
        year: 1991,
        where: 'Physical Review A 44, 866–875',
        doi: '10.1103/PhysRevA.44.866',
        text: `Sorts the “particles” of simple rules by how they behave: some wander at random and annihilate, others keep a constant speed and
          turn into new ones when they meet. In rule 54 their number falls very slowly, roughly as time to the power −0.15.`,
        runs: [{ label: 'Run rule 54', ...eca(54, 11), picture: true, alt: 'Particles with a fine texture move and collide on a striped background', caption: 'Rule 54 from a random row' }],
      },
      {
        id: 'hanson-crutchfield-1997',
        title: 'Computational mechanics of cellular automata: an example',
        authors: 'James E. Hanson, James P. Crutchfield',
        year: 1997,
        where: 'Physica D 103, 169–189',
        doi: '10.1016/S0167-2789(96)00259-X',
        text: `Takes rule 54 apart. A filter removes the regular background, so that only the particles remain; then the paper lists them and
          studies what their collisions produce.`,
      },
      {
        id: 'martinez-2012',
        title: 'On soliton collisions between localizations in complex elementary cellular automata: Rules 54 and 110 and beyond',
        authors: 'Genaro J. Martínez, Andrew Adamatzky, Fangyue Chen, Leon Chua',
        year: 2012,
        where: 'Complex Systems 21, 117–142',
        doi: '10.25088/ComplexSystems.21.2.117',
        free: 'https://arxiv.org/abs/1301.6258',
        text: `Looks for collisions after which the gliders fly on unchanged, like solitons. Rule 110 has them between two gliders; in rule 54
          they take several gliders at once, and the paper gives a catalog of 14.`,
      },
      {
        id: 'sabrie-torma-2026',
        title: 'Limit dynamics of elementary cellular automaton 18',
        authors: 'Hervé Sabrié, Ilkka Törmä',
        year: 2026,
        where: 'Ergodic Theory and Dynamical Systems 46(9), 2293–2312',
        doi: '10.1017/etds.2026.10300',
        free: 'https://arxiv.org/abs/2308.12744',
        text: `In rule 18 “kinks” wander through the pattern and annihilate in pairs. Since the 1980s it has been conjectured that they thin out as fast
          as random walkers do. The paper finds a gap in a published proof that they disappear at all, so even this simple rule is not settled.`,
        runs: [{ label: 'Run rule 18', ...eca(18, 12), picture: true, alt: 'White triangles of all sizes on a blue lattice', caption: 'Rule 18: the kinks are hidden in the disorder' }],
      },
    ],
  },
  {
    id: 'lifetime',
    title: 'How long does it take to settle?',
    intro: 'On a finite ring every run ends in a cycle. How soon that happens, and how the time grows with the ring, tells order from chaos.',
    papers: [
      {
        id: 'langton-1990',
        title: 'Computation at the edge of chaos: phase transitions and emergent computation',
        authors: 'Christopher G. Langton',
        year: 1990,
        where: 'Physica D 42, 12–37',
        doi: '10.1016/0167-2789(90)90064-V',
        free: 'https://www.osti.gov/servlets/purl/7264125',
        text: `Orders rules by λ, the share of the rule table that does not lead to the quiet state. Between order and chaos the time to settle grows
          sharply, and Langton places class 4 there. The one-dimensional examples have four colors and read five cells.`,
      },
      {
        id: 'hudcova-mikolov-2021',
        title: 'Classification of discrete dynamical systems based on transients',
        authors: 'Barbora Hudcová, Tomáš Mikolov',
        year: 2021,
        where: 'Artificial Life 27, 220–245',
        doi: '10.1162/artl_a_00342',
        free: 'https://arxiv.org/abs/2108.01573',
        text: `Measures the average time to settle on larger and larger rings and classifies rules by its growth. For chaotic rules such as 45 it is
          exponential, for rule 110 and code 1635 linear. Our <a href="./class-4-candidates.html">class 4 candidates</a> were found with this method.`,
        runs: [
          { label: 'Run code 1635', ...k3(1635, 13), picture: true, alt: 'Tangles of triangles and narrow columns on an orange background', caption: 'Code 1635 from a random row' },
          { label: 'Run rule 45', ...eca(45, 14) },
        ],
      },
      {
        id: 'lei-2016',
        title: 'Code 1599 cellular automaton new patterns',
        authors: 'Minjie Lei',
        year: 2016,
        where: 'Complex Systems 25, 285–296',
        doi: '10.25088/ComplexSystems.25.4.285',
        free: 'https://content.wolfram.com/sites/13/2018/02/25-4-3.pdf',
        text: `Code 1599 is known for running 8,282 steps from a single cell before it repeats. Lei starts it on striped backgrounds instead, and it draws
          patterns of much simpler rules, among them the nested triangles of rule 150. These runs use the first rows printed in the paper.`,
        runs: [
          { label: 'Run it like rule 150', states: 3, mode: 'totalistic', rule: 1599, row: { core: '212', background: '0110' }, picture: true, alt: 'Nested triangles inside a large triangle on a striped background', caption: 'Code 1599 on the background 0110' },
          { label: 'Run it like rule 30', states: 3, mode: 'totalistic', rule: 1599, row: { core: '0202202', background: '21121211' } },
        ],
      },
    ],
  },
  {
    id: 'universality',
    title: 'Which rules can compute anything?',
    intro: 'A universal rule can run any program, once the program is written into the first row.',
    papers: [
      {
        id: 'lindgren-nordahl-1990',
        title: 'Universal computation in simple one-dimensional cellular automata',
        authors: 'Kristian Lindgren, Mats G. Nordahl',
        year: 1990,
        where: 'Complex Systems 4, 299–318',
        free: 'https://content.wolfram.com/sites/13/2018/02/04-3-4.pdf',
        text: `Constructs two small universal rules: one with seven colors that reads three cells, and one with four colors that reads five.`,
      },
      {
        id: 'cook-2004',
        title: 'Universality in elementary cellular automata',
        authors: 'Matthew Cook',
        year: 2004,
        where: 'Complex Systems 15, 1–40',
        doi: '10.25088/ComplexSystems.15.1.1',
        free: 'https://content.wolfram.com/sites/13/2018/02/15-1-1.pdf',
        text: `The proof that rule 110, with two colors and three cells, is universal. Gliders carry the data, and their collisions do the computing.
          It needs a carefully prepared first row; a random one, as here, only shows the gliders.`,
        runs: [{ label: 'Run rule 110', ...eca(110, 15), picture: true, alt: 'Gliders with triangles cross a fine regular background', caption: 'Rule 110 from a random row' }],
      },
      {
        id: 'neary-woods-2006',
        title: 'P-completeness of cellular automaton Rule 110',
        authors: 'Turlough Neary, Damien Woods',
        year: 2006,
        where: 'ICALP 2006, Lecture Notes in Computer Science 4051, 132–143',
        doi: '10.1007/11786986_13',
        free: 'https://mural.maynoothuniversity.ie/id/eprint/15737/1/DW_P-completeness.pdf',
        text: `Rule 110 simulates a Turing machine in polynomial time; before, the known construction was exponentially slower. It follows that predicting
          the rule is as hard as any problem solvable in polynomial time, so a real shortcut is unlikely to exist.`,
      },
      {
        id: 'ollinger-richard-2009',
        title: 'A particular universal cellular automaton',
        authors: 'Nicolas Ollinger, Gaétan Richard',
        year: 2009,
        where: 'Electronic Proceedings in Theoretical Computer Science 1, 205–214',
        doi: '10.4204/EPTCS.1.20',
        free: 'https://arxiv.org/abs/0906.3227',
        text: `Asks for more than computing: an “intrinsically universal” rule can imitate every other cellular automaton. The authors build one with
          four colors that reads three cells; the smallest one before it had six.`,
      },
    ],
  },
]

export interface Journal {
  id: string
  /** As in the `where` of its papers: the page lists those under the journal. */
  title: string
  text: string
  links: { label: string; href: string }[]
}

/** Facts from the journals’ own pages, checked on 2026-12-28. */
export const JOURNALS: Journal[] = [
  {
    id: 'complex-systems',
    title: 'Complex Systems',
    text: `Founded by Stephen Wolfram in 1987 and published four times a year. It covers systems with simple parts and complex behavior:
      cellular automata, networks, chaos and models of society. Every article is free to read, and authors pay nothing.`,
    links: [
      { label: 'Current issue', href: 'https://www.complex-systems.com/current/' },
      { label: 'All issues', href: 'https://www.complex-systems.com/archives/' },
      { label: 'For authors', href: 'https://www.complex-systems.com/contribute/' },
    ],
  },
  {
    id: 'journal-of-cellular-automata',
    title: 'Journal of Cellular Automata',
    text: `Devoted to cellular automata alone since 2006: their theory, and their use as models in physics, biology, traffic or cryptography.
      The editor-in-chief is Andrew Adamatzky. Abstracts are open to everyone; the full texts need a subscription, so look for a free copy by the authors.`,
    links: [
      { label: 'Journal page', href: 'https://www.oldcitypublishing.com/journals/jca-home/' },
      { label: 'All issues', href: 'https://www.oldcitypublishing.com/journals/jca-home/jca-issue-contents/' },
    ],
  },
]
