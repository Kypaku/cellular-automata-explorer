// The pages of the library (public/library.html) and the navigation line at the top of each of them.
// The files stay next to index.html, not in a folder: their addresses are published and must keep working.
export interface LibraryPage {
  file: string
  label: string
  /** What the page is for, shown in the library. */
  about: string
}

export interface LibraryGroup {
  title: string
  pages: LibraryPage[]
}

export const LIBRARY: LibraryGroup[] = [
  {
    title: 'Rules',
    pages: [
      {
        file: 'examples.html',
        label: 'Rule examples',
        about: 'Three patterns grown from one cell, explained step by step: rule 30, rule 90 and totalistic rule 1599. A good place to start.',
      },
      {
        file: 'class-4-candidates.html',
        label: 'Class 4 candidates',
        about: 'The three-color totalistic rules whose structures keep moving and colliding the longest, with pictures and a link to run each one.',
      },
      {
        file: 'dataset.html',
        label: 'Rule table',
        about: 'How many rules of three complete families are periodic, complex or chaotic, and how many have gliders. Select a number to see the rules behind it.',
      },
    ],
  },
  {
    title: 'Reading and programs',
    pages: [
      {
        file: 'papers.html',
        label: 'Papers',
        about: 'Research on one-dimensional cellular automata, grouped by question and described in plain words, and two journals that publish it.',
      },
      {
        file: 'software.html',
        label: 'Other programs',
        about: 'Other software for one-dimensional cellular automata: which rules each program runs, whether it works in a browser and what it does better than CA2026.',
      },
    ],
  },
]

/** The navigation line of a library page: the simulator, the library and the other pages. */
export function siteNav(self: string): string {
  const pages = LIBRARY.flatMap((group) => group.pages).filter((page) => page.file !== self)
  const links = [{ file: '', label: 'CA2026 simulator' }, { file: 'library.html', label: 'Library' }, ...pages]
  return `<nav aria-label="Site">${links.map(({ file, label }) => `<a href="./${file}">${label}</a>`).join('')}</nav>`
}
