export function knownKgPerUnit(unit) {
 const name=String(unit||'').trim().toLocaleLowerCase('es');
 if(['kg','kilogramo','kilogramos'].includes(name))return 1;
 if(['g','gr','gramo','gramos'].includes(name))return 0.001;
 return null;
}

export function compareCostPerKg(quantity,unitCost,kgPerUnit,previous={}) {
 const count=Number(quantity),cost=Number(unitCost),weight=Number(kgPerUnit);
 if(!Number.isFinite(count)||count<=0||!Number.isFinite(cost)||cost<=0||!Number.isFinite(weight)||weight<=0)return null;
 const kilograms=count*weight,total=count*cost;
 const oldKilograms=Number(previous.kg_comparables)||0;
 const oldCost=Number(previous.costo_comparable)||0;
 return {kilograms,costPerKg:total/kilograms,averageWithPurchase:(oldCost+total)/(oldKilograms+kilograms)};
}

export function unitCostFromTotal(quantity,total) {
 const count=Number(quantity),amount=Number(total);
 if(!Number.isFinite(count)||count<=0||!Number.isFinite(amount)||amount<=0)return null;
 return Math.round((amount/count+Number.EPSILON)*10000)/10000;
}
