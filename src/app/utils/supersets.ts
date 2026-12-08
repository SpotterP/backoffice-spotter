// Superseries: ejercicios seguidos que se hacen sin descanso entre ellos. Cada uno lleva el número de su grupo.

// La API admite entre 2 y 4 ejercicios por superserie
export const MAX_SUPERSET_SIZE = 4;

/** Para cada ejercicio, si está unido con el siguiente */
export function supersetLinks(groups: (number | undefined)[]): boolean[] {
  return groups.map((group, i) => group !== undefined && group === groups[i + 1]);
}

/** Los números de grupo a partir de las uniones: 1, 2... en orden. Un ejercicio suelto no lleva número */
export function supersetGroups(links: boolean[]): (number | undefined)[] {
  const groups: (number | undefined)[] = links.map(() => undefined);
  let next = 1;

  for (let i = 0; i + 1 < links.length; i++) {
    if (!links[i]) continue;
    groups[i] ??= next++;
    groups[i + 1] = groups[i];
  }
  return groups;
}

/** Si se puede unir el ejercicio `i` con el siguiente sin pasar del máximo */
export function canLinkSuperset(links: boolean[], i: number): boolean {
  if (i + 1 >= links.length) return false;

  let size = 2;
  for (let j = i - 1; j >= 0 && links[j]; j--) size++;
  for (let j = i + 1; j < links.length && links[j]; j++) size++;
  return size <= MAX_SUPERSET_SIZE;
}
