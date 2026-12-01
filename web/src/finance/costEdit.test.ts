import { describe, expect, it } from 'vitest';
import { defaultSettings, planFor, rupees, withCostAmount, withPlanFrom } from './model';

const gym = (s: ReturnType<typeof defaultSettings>, ym: string) => planFor(s, ym).periodic.find((p) => p.id === 'gym')?.amount;
const rent = (s: ReturnType<typeof defaultSettings>, ym: string) => planFor(s, ym).fixed.find((f) => f.id === 'rent')?.amount;

describe('withCostAmount', () => {
  const s = defaultSettings('2026-10-05');

  it('changes one month only, and the plan before and after stays', () => {
    const d = withCostAmount(s, 'periodic', 'gym', rupees(12000), '2026-12', '2026-12');
    expect(gym(d, '2026-11')).toBe(rupees(17750));
    expect(gym(d, '2026-12')).toBe(rupees(12000));
    expect(gym(d, '2027-12')).toBe(rupees(17750));
    expect(d.periodic.find((p) => p.id === 'gym')?.amount).toBe(rupees(17750));
  });

  it('changes from a month on', () => {
    const d = withCostAmount(s, 'periodic', 'gym', rupees(15000), '2026-12', null);
    expect(gym(d, '2026-11')).toBe(rupees(17750));
    expect(gym(d, '2026-12')).toBe(rupees(15000));
    expect(gym(d, '2028-12')).toBe(rupees(15000));
    expect(d.planHistory).toHaveLength(1);
  });

  it('keeps earlier plan changes and other costs as they were', () => {
    const raised = withPlanFrom(s, { ...s, salary: rupees(70000) }, '2026-11');
    const d = withCostAmount(raised, 'fixed', 'rent', rupees(18000), '2026-10', '2026-10');
    expect(planFor(d, '2026-10').salary).toBe(rupees(62000));
    expect(rent(d, '2026-10')).toBe(rupees(18000));
    expect(rent(d, '2026-11')).toBe(rent(s, '2026-11'));
    expect(planFor(d, '2026-11').salary).toBe(rupees(70000));
    expect(d.salary).toBe(rupees(70000));
  });

  it('putting a month back to the plan joins the history up again', () => {
    const once = withCostAmount(s, 'periodic', 'gym', rupees(12000), '2026-12', '2026-12');
    const back = withCostAmount(once, 'periodic', 'gym', rupees(17750), '2026-12', '2026-12');
    expect(back.planHistory).toEqual([]);
    expect(gym(back, '2026-12')).toBe(rupees(17750));
  });
});
