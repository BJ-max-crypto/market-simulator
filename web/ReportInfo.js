export const notes = {
  'Meal kits': {
    title: 'Meal kits for one',
    question: 'Would delivery fit a solo cook’s schedule?',
    test: 'Show a sample delivery window and the total cost for three dinners. Ask which meals the kit would replace and what might go to waste.',
  },
  'Bike rentals': {
    title: 'Commuter bike rentals',
    question: 'What happens when the bike needs repairs?',
    test: 'Show the monthly fee, theft deductible and replacement policy. Ask how a commuter would get to work while the bike is in the shop.',
  },
  'Team calendar': {
    title: 'Volunteer shift calendar',
    question: 'Can a volunteer swap shifts without help?',
    test: 'Give a coordinator and a volunteer a sample rota. Watch them trade a shift and check whether both know who is covering it.',
  },
};

export function Method({ limits }) {
  return <>
      <p>{limits.model === 'mock' ? 'This example uses random responses.' :
        'Anthropic generated the reactions and matched them to reference statements. Intent counts the two strongest purchase categories.'}
        {' '}Each bar spans a 95% interval from 1,000 resamples. Overlapping ranges make rankings uncertain.
        These fictional groups may poorly represent the intended audience. Real customer demand is unverified.</p>
      <small>{limits.model} · Seed {limits.seed} · Engine {limits.version}</small>
  </>;
}
