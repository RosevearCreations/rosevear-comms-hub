// Private server rendering only. Authenticated hosts select the audience and
// supply enrolled adapters. No public links, raw receipts, or sending controls.
import {ql555ReviewLocalizedDraft} from './ql555-localized-accessible-draft.mjs';

const escapeText = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const labels={
 'en-CA':['Skip to message','Customer preview','Operator review','Reviewed draft. No message sent.'],
 'fr-CA':['Aller au message','Aperçu client','Révision par le personnel','Brouillon révisé. Aucun message envoyé.']
};

export async function ql573Preview({audience,authenticate,review}={}){
 const unavailable={status:403,html:'',canSend:false};
 try{
  if(!['customer','operator'].includes(audience))return unavailable;
  const {now=Date.now,readFacts,reviewDraft,preference}=review;
  const {scope,policy,request,grant,approval}=structuredClone({
   scope:review.scope,policy:review.policy,request:review.request,grant:review.grant,
   approval:{policy:preference.policy,consentPolicy:preference.consentPolicy,request:preference.request}
  });
  const {readCurrent,readPreferences}=preference;
  const session=structuredClone(await authenticate());
  const principal=audience==='operator'?scope.operatorDigest:scope.subjectDigest;
  const start=now();
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(session.expiresAtMs)||session.expiresAtMs<=start||
     session.verified!==true||session.audience!==audience||session.principalDigest!==principal||
     !['sourceApp','tenantDigest','brandDigest'].every(k=>scope[k]===session[k]))return unavailable;
  const checked=await ql555ReviewLocalizedDraft({scope,policy,request,grant,now,readFacts,reviewDraft,
    preference:{...approval,readCurrent,readPreferences}});
  const end=now();
  if(!Number.isSafeInteger(end)||end<start||checked.state!=='HUMAN_REVIEWED_LOCALIZED_DRAFT_ONLY'||
     checked.humanApprovalVerified!==true||end>=Math.min(session.expiresAtMs,checked.expiresAtMs))return unavailable;
  const {language,subject,text}=checked.draft;
  const [skip,customer,operator,status]=labels[language];
  const title=audience==='operator'?operator:customer;
  const html=`<!doctype html><html lang="${language}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{font:1.125rem/1.6 system-ui;color:#163142;background:white;margin:1.25rem auto;padding:0 1rem;max-width:38rem;overflow-wrap:anywhere}
a{color:#064e82} :focus{outline:3px solid #964000;outline-offset:3px} h1,h2{line-height:1.3}
article{border-inline-start:.3rem solid #176259;padding-inline-start:1rem}article p{white-space:pre-line}</style></head>
<body><a href="#message">${skip}</a><main><h1>${title}</h1><p role="status">${status}</p>
<article id="message" tabindex="-1" aria-labelledby="subject"><h2 id="subject">${escapeText(subject)}</h2>
<p>${escapeText(text)}</p></article></main></body></html>`;
  return {status:200,html,headers:{'Cache-Control':'private, no-store','Content-Type':'text/html; charset=utf-8'},
    canSend:false,fieldCertified:false};
 }catch{return unavailable}
}
