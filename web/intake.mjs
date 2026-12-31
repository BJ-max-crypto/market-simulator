export const questions=[
  ['Problem','What problem are you solving?','Freelancers lose hours chasing overdue invoices.'],
  ['Solution','How would you solve it?','Send a reminder when an invoice becomes overdue.'],
  ['Target customer','Who has this problem?','Independent designers with several active clients'],
  ['Monthly price','What would you charge per month?','USD 12 per freelancer'],
  ['Current alternative','What do they use today?','A spreadsheet and calendar reminders'],
  ['Channel','Where would you reach them?','Design community newsletters']
];
export const total=questions.length+1;
export function hint(index,value){
  if(!value.trim())return '';
  if(index===2 && /^(everyone|anyone|all|people|everybody)[.!]?$/i.test(value.trim()))
    return 'Name one group and when they face this problem.';
  if(index!==3 && value.trim().split(/\s+/).length<3)
    return 'Add a specific example if you have one.';
  return '';
}
export function restore(raw){
  const draft=JSON.parse(raw||'null');
  return Array.isArray(draft) && draft.length===questions.length &&
    draft.every(v=>typeof v==='string' && v.length<=1000) ? draft : questions.map(()=>'');
}

export function answerLength(answers){
  return answers.reduce((sum, answer)=>sum+answer.trim().length,0);
}

export function ideaText(answers){
  if(!answers.slice(0,-1).every(value=>value.trim()))return '';
  return answers.map((value,i)=>value.trim()?questions[i][0]+': '+value.trim():'').filter(Boolean).join('\n');
}

export function resumeStep(answers, stored){
  const missing=answers.slice(0,-1).findIndex(value=>!value.trim());
  const limit=missing<0 ? questions.length : missing;
  const step=Number(stored);
  return stored!==null && Number.isInteger(step) && step>=0 && step<=limit ? step : limit;
}
