import assert from 'node:assert/strict';
import test from 'node:test';
import { validateMovie } from '../src/controllers/adminController.js';

const validMovie = {
  title: 'Future Film',
  genre: 'Drama',
  duration_min: 120,
  release_year: 2027,
  release_date: '2027-01-15',
  age_rating: 'Not rated'
};

test('movie validation accepts a release date matching its release year', () => {
  assert.equal(validateMovie(validMovie).release_date, '2027-01-15');
});

test('movie validation rejects an invalid or mismatched release date', () => {
  assert.throws(() => validateMovie({ ...validMovie, release_date: '2027-02-30' }));
  assert.throws(() => validateMovie({ ...validMovie, release_year: 2026 }));
});

test('movie validation allows movies without an exact release date', () => {
  assert.equal(validateMovie({ ...validMovie, release_date: '' }).release_date, null);
});
