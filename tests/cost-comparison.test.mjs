import test from 'node:test';
import assert from 'node:assert/strict';
import {knownKgPerUnit,compareCostPerKg,unitCostFromTotal} from '../js/utils/cost-comparison.js';

test('compara sacos de peso diferente por kg, no por número de sacos',()=>{
 const first=compareCostPerKg(1,30,50);
 assert.equal(first.costPerKg,0.6);
 const second=compareCostPerKg(4,50,25,{kg_comparables:first.kilograms,costo_comparable:30});
 assert.equal(second.kilograms,100);
 assert.equal(second.costPerKg,2);
 assert.ok(Math.abs(second.averageWithPurchase-230/150)<1e-10);
});

test('kg y gramos tienen equivalencia conocida; un saco sin peso no tiene precio por kg',()=>{
 assert.equal(knownKgPerUnit(' kg '),1);
 assert.equal(knownKgPerUnit('gramos'),0.001);
 assert.equal(knownKgPerUnit('sacos'),null);
 assert.equal(compareCostPerKg(4,50,0),null);
});

test('cuatro sacos por S/ 200 producen S/ 50 por saco',()=>{
 assert.equal(unitCostFromTotal(4,200),50);
 assert.equal(compareCostPerKg(4,unitCostFromTotal(4,200),50).costPerKg,1);
 const combined=compareCostPerKg(4,50,50,{kg_comparables:50,costo_comparable:30});
 assert.equal(combined.averageWithPurchase,0.92);
});
