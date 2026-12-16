export const categories = ['noun', 'verb', 'adjective', 'misc'];

export const fields = {
  noun: ['English', 'Indefinite Singular', 'Definite Singular', 'Indefinite Plural', 'Definite Plural', 'Pronunciation', 'Example'],
  verb: ['English', 'Infinitive', 'Present', 'Past', 'Present Perfect', 'Pronunciation', 'Example'],
  adjective: ['English', 'Base (m/f)', 'Neuter (-t)', 'Plural / Definite (-e)', 'Comparative / Superlative', 'Pronunciation', 'Example'],
  misc: ['English', 'Norwegian', 'Category / Usage', 'Example', 'Pronunciation', 'Note']
};

export const shuffle = (arr) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};
