// What public/software.html says: programs that run one-dimensional cellular automata, compared with CA2026.
// Facts were read on the date below from the pages in `source`. When you change a line, check it there first.
export const CHECKED = '2026-12-28'

export interface Program {
  id: string
  name: string
  url: string
  /** Which one-dimensional rules it runs. */
  rules: string
  /** Does it run in the browser? `where` says what it needs. */
  browser: boolean
  where: string
  /** Licence or how the source is available. */
  code: string
  codeUrl?: string
  /** What it does better than CA2026, or what CA2026 cannot do at all. */
  better: string
  /** When to choose it. */
  choose: string
  source: string[]
}

export const PROGRAMS: Program[] = [
  {
    id: 'cellex',
    name: 'Cellex',
    url: 'https://cellex.ea9c.com/',
    rules: 'Any rule table with up to 4,096 entries: up to 11 cells with two colors. Totalistic and reversible rules too. The palette shows 7 colors.',
    browser: true,
    where: 'Browser',
    code: 'Open',
    codeUrl: 'https://github.com/mathieucaroff/cellex',
    better: 'Scrolls down without end, zooms, reads up to 11 cells, runs reversible rules, and shows how a change of one cell spreads.',
    choose: 'to watch one rule for a long time. It is the program closest to CA2026.',
    source: ['https://github.com/mathieucaroff/cellex/blob/HEAD/README.md', 'https://github.com/mathieucaroff/cellex/blob/HEAD/DOCUMENTATION.md'],
  },
  {
    id: 'mcell',
    name: 'MCell',
    url: 'https://mcell.ca/',
    rules: 'Binary rules by Wolfram code, and totalistic rules that read up to 21 cells. Further colors only show the age of a cell.',
    browser: true,
    where: 'Browser',
    code: 'Open (MIT with attribution)',
    codeUrl: 'https://github.com/MiDevel/mcell-webapp',
    better: 'Also runs 11 families of two-dimensional rules and comes with more than 1,500 patterns.',
    choose: 'for one- and two-dimensional automata in one place, with patterns to start from.',
    source: ['https://mcell.ca/pages/mcell.html', 'https://mcell.ca/pages/families.html'],
  },
  {
    id: 'netlogo',
    name: 'NetLogo, model “CA 1D Totalistic”',
    url: 'https://ccl.northwestern.edu/netlogo/models/CA1DTotalistic',
    rules: 'All 2,187 totalistic rules with three colors and three cells. Other models of the library run the 256 elementary rules.',
    browser: true,
    where: 'Browser (NetLogo Web) or desktop',
    code: 'Open (model: CC BY-NC-SA 3.0)',
    codeUrl: 'https://github.com/NetLogo/models',
    better: 'Made for teaching: explanations, things to try, and a short program that students can read and change.',
    choose: 'for a lesson.',
    source: ['https://ccl.northwestern.edu/netlogo/models/CA1DTotalistic'],
  },
  {
    id: 'webca',
    name: 'WebCA (Cellular Automata Laboratory)',
    url: 'https://fourmilab.ch/cellab/webca/',
    rules: 'The 256 elementary rules by number, and any rule you write as a short JavaScript program, with up to 256 states.',
    browser: true,
    where: 'Browser',
    code: 'Rule programs in the public domain',
    codeUrl: 'https://fourmilab.ch/cellab/',
    better: 'Rules can be programs, not only tables. Runs two-dimensional rules and has a detailed manual with a history of the subject.',
    choose: 'to invent a rule that no table can describe.',
    source: ['https://fourmilab.ch/cellab/manual/webca.html', 'https://fourmilab.ch/cellab/manual/rules.html'],
  },
  {
    id: 'wolfram-demonstrations',
    name: 'Wolfram Demonstrations',
    url: 'https://demonstrations.wolfram.com/ExamplesOf1DThreeColorTotalisticCellularAutomata/',
    rules: 'Each demonstration shows its own set of rules, for example three-color totalistic ones.',
    browser: true,
    where: 'Browser',
    code: 'Notebook to download',
    better: 'Many small demonstrations, each about a single idea, often with a reference to <cite>A New Kind of Science</cite>.',
    choose: 'to see one idea explained with a few sliders.',
    source: ['https://demonstrations.wolfram.com/ExamplesOf1DThreeColorTotalisticCellularAutomata/', 'https://demonstrations.wolfram.com/CellularAutomatonBrowser/'],
  },
  {
    id: 'golly',
    name: 'Golly',
    url: 'https://golly.sourceforge.io/',
    rules: 'The 256 elementary rules, and totalistic rules with up to 4 colors that read up to 9 cells, through the script 1D.lua.',
    browser: false,
    where: 'Windows, macOS, Linux. A web version exists; we did not check the script there.',
    code: 'Open',
    codeUrl: 'https://sourceforge.net/projects/golly/',
    better: 'Very large patterns: the hashing algorithm can jump far ahead in time. Scripts in Lua and Python.',
    choose: 'for huge patterns, above all two-dimensional ones.',
    source: ['https://golly.sourceforge.io/', 'https://sourceforge.net/p/golly/code/ci/master/tree/Scripts/Lua/1D.lua'],
  },
  {
    id: 'ddlab',
    name: 'DDLab',
    url: 'https://ddlab.com/',
    rules: 'Any rule table with 2 to 8 colors that reads up to 13 cells, totalistic rules up to 25 cells; less with many colors.',
    browser: false,
    where: 'Linux, macOS, Cygwin, DOS',
    code: 'Open (GPL); institutions pay a registration fee',
    codeUrl: 'https://ddlab.com/',
    better: 'Made for basins of attraction, that is, all states and where they lead; CA2026 has them only for small rings. Also random networks, and automatic sorting of rules by entropy.',
    choose: 'for serious work on basins of attraction.',
    source: ['https://ddlab.com/', 'https://users.sussex.ac.uk/~andywu/update_dec03.html'],
  },
  {
    id: 'cellpylib',
    name: 'CellPyLib',
    url: 'https://cellpylib.org/',
    rules: 'Any number of colors and any neighborhood: tables, totalistic, reversible and asynchronous rules, or your own function.',
    browser: false,
    where: 'Python library',
    code: 'Open (Apache 2.0)',
    codeUrl: 'https://github.com/lantunes/cellpylib',
    better: 'A library: use it in your own scripts, with entropy and mutual information included. Also two-dimensional rules.',
    choose: 'to do your own experiments in Python.',
    source: ['https://github.com/lantunes/cellpylib'],
  },
  {
    id: 'wolfram-language',
    name: 'CellularAutomaton in Wolfram Language',
    url: 'https://reference.wolfram.com/language/ref/CellularAutomaton.html',
    rules: 'Any number of colors and any range, totalistic, weighted, of higher order, or your own function.',
    browser: false,
    where: 'Mathematica and other Wolfram products',
    code: 'Closed, commercial',
    better: 'The most general rules of all, in any number of dimensions, inside a complete system for mathematics.',
    choose: 'if you have a license and want to continue with the results in the same notebook.',
    source: ['https://reference.wolfram.com/language/ref/CellularAutomaton.html'],
  },
  {
    id: 'caxplor',
    name: 'caxplor',
    url: 'https://github.com/lcbarnett/caxplor',
    rules: 'Tables with two colors; the number of cells read can be set.',
    browser: false,
    where: 'Linux, built from source',
    code: 'Open (GPL 3.0)',
    codeUrl: 'https://github.com/lcbarnett/caxplor',
    better: 'Fast, and it can pass the diagram through a second rule as a filter, which makes gliders on a busy background visible.',
    choose: 'to look for gliders in two-color rules on Linux.',
    source: ['https://github.com/lcbarnett/caxplor/blob/HEAD/README.md'],
  },
]

/** The row for CA2026 itself. `limits` is said as plainly as the strengths. */
export const OURS = {
  rules: '2 to 36 colors, 3, 5 or 7 cells, and rules that read up to 8 previous rows. Totalistic rules, rule tables, and a mode in which cells emit the next row.',
  where: 'Browser',
  code: 'Open (MIT)',
  codeUrl: 'https://github.com/Kypaku/cellular-automata-explorer',
  strengths: 'Tests many rules in one go for class, gliders and chaos, and marks what it finds. For a single rule it finds predecessors and draws the basins of attraction of a small ring. A link carries the rule and its first row, so others can see the same picture. The results for three complete rule spaces are an <a href="./dataset.html">open dataset</a>.',
  limits: 'One dimension only, and at most seven cells in a row. The diagram has a fixed height and does not scroll on. There is no option for reversible rules, and no scripting inside the program.',
}
