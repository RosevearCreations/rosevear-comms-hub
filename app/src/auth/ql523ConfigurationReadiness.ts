/** QL-523: safe inventory of PUBLIC browser build flags and nonsecret release
 * dependencies. This never reads, returns, logs or displays their values. It
 * cannot inspect Cloudflare Worker runtime secrets or approve a provider. */
export type Ql523Status = 'CONFIGURED'|'DISABLED_AS_REQUIRED'|'REVIEW'|'NOT_INSPECTABLE'|'HOLD';
export type Ql523Row = {label:string;variableNames:readonly string[];status:Ql523Status;detail:string};
export type Ql523ConfigurationState = {
  rows:readonly Ql523Row[];
  readyForOwnerLogin:boolean;
  readyForCustomerOperations:false;
  mayReadSecrets:false;
  mayEnableProviders:false;
  mayStartReceiver:false;
};

export function ql523ConfigurationReadiness(input:{
  ownerPortal:{enabled:boolean;ready:boolean};
  hostedData:{enabled:boolean;ready:boolean;urlConfigured:boolean;publishableKeyConfigured:boolean};
  aal2:boolean;
}):Ql523ConfigurationState {
  const {ownerPortal,hostedData,aal2}=input;
  return {
    readyForOwnerLogin:ownerPortal.ready,
    readyForCustomerOperations:false,mayReadSecrets:false,
    mayEnableProviders:false,mayStartReceiver:false,
    rows:[
      {label:'Separate Master owner sign-in',
       variableNames:['VITE_ENABLE_MASTER_OWNER_LOGIN'],
       status:ownerPortal.ready?'CONFIGURED':'REVIEW',
       detail:ownerPortal.ready?'Browser build permits the protected owner route; individual login and MFA still must be verified.':
         ownerPortal.enabled?'Verified project URL or publishable-only key needs review.':'Owner route is intentionally disabled in this build.'},
      {label:'Public Supabase Auth origin',
       variableNames:['VITE_SUPABASE_URL','VITE_SUPABASE_PUBLISHABLE_KEY'],
       status:ownerPortal.ready?'CONFIGURED':'REVIEW',
       detail:ownerPortal.ready?'The browser-facing Auth client has the expected project origin and a publishable key. Key value is withheld.':
         'Verify the expected Auth origin and publishable-only key at the deployment build-variable store. Never paste secrets here.'},
      {label:'Optional hosted customer data reads',
       variableNames:['VITE_ENABLE_SUPABASE_CLIENT','VITE_ENABLE_HOSTED_DATABASE'],
       status:!hostedData.enabled&&!hostedData.ready?'DISABLED_AS_REQUIRED':'REVIEW',
       detail:!hostedData.enabled&&!hostedData.ready?'Both hosted-data gates are not jointly enabled. No customer access is conferred.':
         'One or both hosted-data gates are enabled: manual authorization, RLS and tenant verification required; not approved by QL-523.'},
      {label:'Individual account assurance',
       variableNames:[],
       status:aal2?'CONFIGURED':'REVIEW',
       detail:aal2?'Current browser completed owner AAL2; peer session and signed membership require separate evidence.':
         'Current session AAL2 not verified. This screen cannot set up or bypass MFA.'},
      {label:'Private provider, signing and runtime credentials',
       variableNames:[],
       status:'NOT_INSPECTABLE',
       detail:'Cloudflare runtime secret values, Windows keys and independently signed provider endpoints are never available in this browser.'},
      {label:'Six source approvals and private receiver',
       variableNames:[],
       status:'HOLD',
       detail:'Six connections are DISCONNECTED / HOLD. QL-340C remains OFF. No provider calls, customer sends or signed enrollments were performed.'}
    ]
  };
}
