// 데모 입력/출력 비교용 순수 함수. 실제 서비스에서는 검증된 서버의 입력과 원자적 DB 전환이 필요하다.
export function allowed({verified, email, role, approved}) {
  if (verified !== true || approved !== true || typeof email !== "string") return false;
  const parts = email.trim().toLowerCase().split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1] || /\s/.test(email.trim())) return false;
  return role === "alumni" || (role === "student" && parts[1] === "korea.ac.kr");
}
export function amount(fares, cap=20000) {
  if (!Array.isArray(fares) || fares.length < 1 || fares.length > 3 ||
      !Number.isSafeInteger(cap) || cap < 1) throw Error("invalid");
  let total=0;
  for (const f of fares) {
    if (!Number.isSafeInteger(f) || f<=0 || !Number.isSafeInteger(total+f)) throw Error("invalid");
    total+=f;
  }
  return Math.min(total, cap);
}
export function placeCandidate(distance, accuracy) {
  return Number.isFinite(distance) && distance>=0 && Number.isFinite(accuracy) &&
    accuracy>0 && accuracy<=50 && distance+accuracy<=200;
}
export function canReveal(r, sponsor, now) {
  return r.status==="RESERVED" && !!sponsor && sponsor===r.sponsor &&
    (r.directTransfer===true || r.consentFor===r.reservation) && !!r.reservation && now<r.expires &&
    r.revealedAt===null;
}
export function advance(r,event,now) {
  if(event==="expire" && r.status==="RESERVED" && now>=r.expires && r.revealedAt===null)
    return {...r,status:"OPEN",reservation:null,consentFor:null,sponsor:null,expires:null};
  if(event==="send" && r.status==="REVEALED") return {...r,status:r.directTransfer ? "RECEIVED" : "SENT"};
  if(r.directTransfer && r.status==="RECEIVED" && event==="dispute") return {...r,status:"DISPUTED"};
  if(event==="receive" && r.status==="DISPUTED") return {...r,status:"RECEIVED"};
  if(r.directTransfer && event==="receive") throw Error("blocked");
  if(["REVEALED","SENT"].includes(r.status) && event==="dispute") return {...r,status:"DISPUTED"};
  if(["REVEALED","SENT","RECEIVED"].includes(r.status) && event==="receive") return {...r,status:"RECEIVED"};
  throw Error("blocked");
}
export function total(rows) {
  const unique = new Map(rows.filter(r=>r.status==="RECEIVED").map(r=>[r.id,r.amount]));
  return [...unique.values()].reduce((a,b)=>a+b,0);
}
