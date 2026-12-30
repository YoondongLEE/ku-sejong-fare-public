import test from 'node:test';
import assert from 'node:assert/strict';
import {allowed,amount,placeCandidate,canReveal,advance,total} from './policy.mjs';
const student={verified:true,approved:true,email:'fixture@KOREA.AC.KR',role:'student'};
const held={id:'dummy-1',reservation:'v1',sponsor:'d1',consentFor:'v1',expires:900,status:'RESERVED',amount:15300,revealedAt:null};
const seen={...held,status:'REVEALED',revealedAt:10};
test('기존 Gmail 재학생도 증빙 승인과 이메일 검증 후 이용 가능',()=>{
  assert.ok(allowed(student));
  const gmail = {...student,email:'fixture+student@GMAIL.COM'};
  assert.ok(allowed(gmail));
  assert.ok(allowed({...gmail,role:'alumni'}));
  assert.ok(!allowed({...gmail,approved:false}));
  assert.ok(!allowed({...gmail,verified:false}));
  assert.ok(!allowed({...gmail,email:'x@gmail.com.example.org'}));
  for(const p of [{email:'x@korea.ac.kr.example.org'},{email:'n@example.org'},{verified:false},{approved:false},{role:'admin'}])
    assert.equal(allowed({...student,...p}),false);
});
test('동문은 개인 메일과 졸업 인증',()=>{
  const a={...student,email:'alum@example.org',role:'alumni'};
  assert.ok(allowed(a)); assert.ok(!allowed({...a,approved:false}));
});
test('환승 구간의 실결제액 전액 합산',()=>{assert.equal(amount([13800,1500]),15300);assert.equal(amount([210000,6000]),216000)});
test('잘못된 영수증 금액과 수량',()=>{for(const a of [[],[0],[-1],[0.5],['1200'],[1,2,3,4]])assert.throws(()=>amount(a))});
test('위치 경계는 오차 포함, 실제 참석 승인은 별도',()=>{
  assert.ok(placeCandidate(150,50));
  for(const p of [[151,50],[100,51],[1,0],[null,10],[-1,5]]) assert.ok(!placeCandidate(...p));
});
test('기존 신청의 계좌 열람에는 예약별 동의와 기한 필요',()=>{
  assert.ok(canReveal(held,'d1',899));
  assert.ok(!canReveal(held,'d2',1)); assert.ok(!canReveal(held,'d1',900));
  for(const consentFor of ['v0',null]) assert.ok(!canReveal({...held,consentFor},'d1',20));
});
test('만료된 미열람 건만 재개',()=>{
  const open=advance(held,'expire',900);assert.equal(open.status,'OPEN');assert.equal(open.consentFor,null);
  assert.throws(()=>advance(held,'expire',899));assert.throws(()=>advance(seen,'expire',901));
});
test('미입금 신고 후 재배정 잠금',()=>{
  const row=advance(seen,'dispute');assert.equal(row.status,'DISPUTED');assert.throws(()=>advance(row,'expire',901));
});
test('기존 신청의 송금 표시는 미집계, 수령 재시도는 한 번만',()=>{
  const sent=advance(seen,'send');assert.equal(total([sent]),0);
  const done=advance(sent,'receive');assert.equal(total([done,advance(done,'receive')]),15300);
});
test('기존 신청에서 학생이 직접 수령 확인',()=>{
  assert.equal(advance(seen,'receive').status,'RECEIVED');assert.throws(()=>advance(held,'receive'));
});
test('사전 동의 후 즉시 계좌 열람, 송금 표시로 완료하고 신고 시 집계 제외',()=>{
  const direct={...held,consentFor:null,directTransfer:true};
  assert.ok(canReveal(direct,'d1',1));
  assert.ok(!canReveal(direct,'d2',1));
  assert.ok(!canReveal(direct,'d1',900));
  const done=advance({...seen,directTransfer:true},'send');
  assert.equal(total([done]),15300);
  assert.equal(total([advance(done,'dispute')]),0);
});
