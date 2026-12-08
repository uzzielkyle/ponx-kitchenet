import { test } from 'node:test';
import assert from 'node:assert/strict';
import { easter, themeForDate } from './index.ts';

test('Easter dates', () => {
	assert.equal(easter(2026), '2026-04-05');
	assert.equal(easter(2027), '2027-03-28');
	assert.equal(easter(2028), '2028-04-16');
});

test('themes by delivery date', () => {
	const cases: [string, string][] = [
		['2026-12-09', 'christmas'], ['2026-12-25', 'christmas'], ['2026-12-26', 'newyear'], ['2027-01-01', 'newyear'], ['2027-01-03', 'plain'],
		['2027-02-05', 'cny'], ['2027-02-14', 'valentines'], ['2027-03-21', 'holyweek'], ['2027-03-28', 'holyweek'], ['2027-03-29', 'summer'],
		['2027-05-09', 'mothers'], ['2027-05-03', 'mothers'], ['2027-05-10', 'summer'], ['2027-06-20', 'fathers'], ['2027-06-12', 'independence'],
		['2027-11-01', 'undas'], ['2027-08-15', 'plain'],
	];
	for (const [d, t] of cases) assert.equal(themeForDate(d), t, d);
});
