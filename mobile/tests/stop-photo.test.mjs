import test from 'node:test';
import assert from 'node:assert/strict';
import { initialView, maxZoom, movePhoto, stopPhotoUrl } from '../src/services/stopPhoto.mjs';

test('the viewer accepts public stop photos and refuses other origins or non-image paths', () => {
  const root = 'https://coufc.coupang.com/api/file/';
  assert.equal(stopPhotoUrl(root + '도착지 사진.JPG'), root + encodeURIComponent('도착지 사진.JPG'));
  assert.equal(stopPhotoUrl(root + 'stop.png'), root + 'stop.png');
  for (const url of [null, '', 'javascript:void(0)', root + '../abc.jpg', root + 'index.html',
    'https://coufc.coupang.com.example.org/api/file/a.jpg', 'http://coufc.coupang.com/api/file/1.jpg']) {
    assert.equal(stopPhotoUrl(url), null);
  }
});

const frame = { width: 300, height: 500, imageWidth: 1200, imageHeight: 800 };
const center = { x: 0, y: 0 };

test('zoom preserves the focal point and limits panning to the visible photo', () => {
  const point = { x: 40, y: 15 };
  const zoomed = movePhoto(initialView, frame, 2, point, point);
  assert.deepEqual(zoomed, { scale: 2, x: -40, y: 0 });
  const moved = movePhoto(zoomed, frame, 1, center, { x: 500, y: 100 });
  assert.deepEqual(moved, { scale: 2, x: 150, y: 0 });
  assert.deepEqual(movePhoto(moved, frame, .2, center, center), initialView);
});

test('portrait photos stay centered horizontally until they fill the viewer', () => {
  const portrait = { ...frame, imageWidth: 200, imageHeight: 1000 };
  const v = movePhoto(initialView, portrait, 2, center, { x: 250, y: 500 });
  assert.deepEqual(v, { scale: 2, x: 0, y: 250 });
  assert.equal(movePhoto(v, portrait, 5, center, center).scale, maxZoom);
});
