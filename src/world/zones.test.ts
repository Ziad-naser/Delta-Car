import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WORLD_ZONES = require('../../public/js/world-zones.js');

test('all zones have unique ids, valid bounds, and valid parent references', () => {
  const ids = new Set<string>();
  for (const z of WORLD_ZONES.ZONES) {
    assert.ok(!ids.has(z.id), `duplicate zone id: ${z.id}`);
    ids.add(z.id);
    assert.ok(z.nameAr && z.nameAr.length > 0, `${z.id} missing nameAr`);
    assert.ok(z.nameEn && z.nameEn.length > 0, `${z.id} missing nameEn`);
    assert.ok(z.bounds.xMin < z.bounds.xMax, `${z.id} invalid x bounds`);
    assert.ok(z.bounds.zMin < z.bounds.zMax, `${z.id} invalid z bounds`);
  }
  for (const z of WORLD_ZONES.ZONES) {
    if (z.parent !== null) {
      assert.ok(ids.has(z.parent), `${z.id} references unknown parent ${z.parent}`);
    }
  }
});

test('every landmark lies inside its declared zone bounds', () => {
  for (const lm of WORLD_ZONES.LANDMARKS) {
    assert.ok(
      WORLD_ZONES.isInZone(lm.x, lm.z, lm.zoneId),
      `landmark ${lm.id} (${lm.x}, ${lm.z}) should be inside ${lm.zoneId}`
    );
  }
});

test('getZoneAt resolves port, downtown, residential, garage, and ocean coordinates accurately', () => {
  assert.equal(WORLD_ZONES.getZoneAt(-1474.33, 301.19)?.id, 'PORT_WAREHOUSE_1');
  assert.equal(WORLD_ZONES.getZoneAt(-1900, -600)?.id, 'PORT_CONTAINERS');
  assert.equal(WORLD_ZONES.getZoneAt(-2800, 350)?.id, 'PORT_NORTH_PIER');
  assert.equal(WORLD_ZONES.getZoneAt(-2800, -600)?.id, 'PORT_SOUTH_PIER');
  assert.equal(WORLD_ZONES.getZoneAt(-2800, 0)?.id, 'PORT_BASIN');
  assert.equal(WORLD_ZONES.getZoneAt(-950, -141)?.id, 'PORT_TUNNEL');
  assert.equal(WORLD_ZONES.getZoneAt(-1800, 0)?.id, 'PORT_TERMINAL');

  assert.equal(WORLD_ZONES.getZoneAt(0, 0)?.id, 'DOWNTOWN_CENTER');
  assert.equal(WORLD_ZONES.getZoneAt(-500, 0)?.id, 'DOWNTOWN_WEST');
  assert.equal(WORLD_ZONES.getZoneAt(500, 0)?.id, 'DOWNTOWN_EAST');

  assert.equal(WORLD_ZONES.getZoneAt(-300.16, 1232.52)?.id, 'RESIDENTIAL_MID_NORTH_WEST');
  assert.equal(WORLD_ZONES.getZoneAt(438.6, 1609.8)?.id, 'RESIDENTIAL_MID_SOUTH_EAST');
  assert.equal(WORLD_ZONES.getZoneAt(-200, 2200)?.id, 'GREEN_VALLEY');
  assert.equal(WORLD_ZONES.getZoneAt(-328, 2964.2)?.id, 'SOUTH_PALMS');

  assert.equal(WORLD_ZONES.getZoneAt(-322, 3134.5)?.id, 'GARAGE_DEALER_ZONE');
  assert.equal(WORLD_ZONES.getZoneAt(1500, 3800)?.id, 'MOUNTAIN_OUTSKIRTS');
  assert.equal(WORLD_ZONES.getZoneAt(-3500, 0)?.id, 'OCEAN_ZONE');
});

test('isInZone matches parent zones for nested sub-zones', () => {
  assert.equal(WORLD_ZONES.isInZone(-1474.33, 301.19, 'PORT_ZONE'), true);
  assert.equal(WORLD_ZONES.isInZone(0, 0, 'DOWNTOWN_CITY'), true);
  assert.equal(WORLD_ZONES.isInZone(-328, 2964.2, 'RESIDENTIAL_ZONE'), true);
  assert.equal(WORLD_ZONES.isInZone(-328, 2964.2, 'PORT_ZONE'), false);
  assert.equal(WORLD_ZONES.isInZone(0, 0, 'RESIDENTIAL_ZONE'), false);
});

test('getDistrictLabel preserves delivery district naming format', () => {
  assert.equal(WORLD_ZONES.getDistrictLabel(-300, 900), 'North District (West)');
  assert.equal(WORLD_ZONES.getDistrictLabel(200, 1500), 'Central City (East)');
  assert.equal(WORLD_ZONES.getDistrictLabel(0, 2200), 'Green Valley (Midtown)');
  assert.equal(WORLD_ZONES.getDistrictLabel(-328, 2964), 'South Palms (West)');
});
