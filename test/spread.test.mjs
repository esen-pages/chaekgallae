import test from 'node:test';
import assert from 'node:assert/strict';
import {spread} from '../src/spots.mjs';

test('붙은 카드는 화면 안에서 서로 떨어진다', () => {
  for (const size of [{x: 300, y: 480}, {x: 620, y: 190}]) {
    const cards = [[150, 90], [160, 95], [170, 92], [150, 100]].map(([x, y]) => ({x, y, w: 105, h: 44}));
    const at = spread(cards, size, () => ({x: 125, y: 78}));
    at.forEach((a, i) => {
      assert(a.x >= 52 && a.x <= size.x - 52 && a.y >= 22 && a.y <= size.y - 22, '화면 밖으로 나가지 않는다');
      at.slice(i + 1).forEach(b => assert(Math.abs(a.x - b.x) > 105 || Math.abs(a.y - b.y) > 44, '겹치지 않는다'));
    });
  }
});

test('이미 떨어진 카드는 움직이지 않는다', () => {
  const cards = [{x: 60, y: 30, w: 100, h: 44}, {x: 240, y: 200, w: 100, h: 44}];
  assert.deepEqual(spread(cards, {x: 300, y: 300}, () => ({x: 120, y: 78})), cards.map(({x, y}) => ({x, y})));
});
