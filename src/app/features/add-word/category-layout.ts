import type { Category } from '../../../backend/models';

interface Field {
  index: number;
  label: string;
  placeholder: string;
  required?: boolean;
  audioPreview?: boolean;
  span2?: boolean;
}
interface CategoryLayout {
  fieldCount: number;
  core: Field[];
  formsTitle: string;
  forms: Field[];
  ipaIndex: number;
  ipaPlaceholder: string;
  exampleIndex: number;
  exampleNoPlaceholder: string;
  exampleEnPlaceholder: string;
}

export const CATEGORY_LAYOUTS: Record<Category, CategoryLayout> = {
  noun: {
    fieldCount: 7,
    core: [
      { index: 0, label: 'English', placeholder: 'e.g. developer', required: true },
      { index: 1, label: 'Indefinite Singular', placeholder: 'e.g. en utvikler', required: true, audioPreview: true }
    ],
    formsTitle: 'Noun Forms',
    forms: [
      { index: 2, label: 'Def. Singular', placeholder: 'utvikleren' },
      { index: 3, label: 'Indef. Plural', placeholder: 'utviklere' },
      { index: 4, label: 'Def. Plural', placeholder: 'utviklerne', span2: true }
    ],
    ipaIndex: 5,
    ipaPlaceholder: 'e.g. /ˈʉːt.vɪk.lər/',
    exampleIndex: 6,
    exampleNoPlaceholder: 'Oslo er en stor og fin by.',
    exampleEnPlaceholder: 'Oslo is a big and nice city.'
  },
  verb: {
    fieldCount: 7,
    core: [
      { index: 0, label: 'English', placeholder: 'e.g. to develop', required: true },
      { index: 1, label: 'Infinitive', placeholder: 'e.g. å utvikle', required: true, audioPreview: true }
    ],
    formsTitle: 'Verb Forms',
    forms: [
      { index: 2, label: 'Present', placeholder: 'utvikler' },
      { index: 3, label: 'Past', placeholder: 'utviklet' },
      { index: 4, label: 'Present Perfect', placeholder: 'har utviklet', span2: true }
    ],
    ipaIndex: 5,
    ipaPlaceholder: 'e.g. /oː ˈʉːt.vɪk.lə/',
    exampleIndex: 6,
    exampleNoPlaceholder: 'Vi snakker norsk sammen hver dag.',
    exampleEnPlaceholder: 'We speak Norwegian together every day.'
  },
  adjective: {
    fieldCount: 7,
    core: [
      { index: 0, label: 'English', placeholder: 'e.g. fast', required: true },
      { index: 1, label: 'Base (m/f)', placeholder: 'e.g. rask', required: true, audioPreview: true }
    ],
    formsTitle: 'Adjective Forms',
    forms: [
      { index: 2, label: 'Neuter (-t)', placeholder: 'raskt' },
      { index: 3, label: 'Plural / Def. (-e)', placeholder: 'raske' },
      { index: 4, label: 'Comparative / Superlative', placeholder: 'raskere / raskest', span2: true }
    ],
    ipaIndex: 5,
    ipaPlaceholder: 'e.g. /rɑsk/',
    exampleIndex: 6,
    exampleNoPlaceholder: 'Toget til flyplassen er veldig raskt.',
    exampleEnPlaceholder: 'The train to the airport is very fast.'
  },
  misc: {
    fieldCount: 6,
    core: [
      { index: 0, label: 'English', placeholder: 'e.g. maybe', required: true },
      { index: 1, label: 'Norwegian', placeholder: 'e.g. Kanskje', required: true, audioPreview: true }
    ],
    formsTitle: 'Usage',
    forms: [
      { index: 2, label: 'Category / Usage', placeholder: 'e.g. Adverb, Politeness', span2: true },
      { index: 5, label: 'Note', placeholder: 'e.g. Used for seasons (om vinteren)', span2: true }
    ],
    ipaIndex: 4,
    ipaPlaceholder: 'e.g. /ˈkɑn.ʃə/',
    exampleIndex: 3,
    exampleNoPlaceholder: 'Kanskje vi kan møtes i morgen?',
    exampleEnPlaceholder: 'Maybe we can meet tomorrow?'
  }
};
