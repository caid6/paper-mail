import test from 'node:test';
import assert from 'node:assert/strict';
import {paperFromUploadedPdf} from '../server/pdf-import.ts';

test('上传 PDF 摘要核对忽略软连字符但仍拒绝正文内容不匹配',async()=>{
 const keys=['AI_PROVIDER','AI_BASE_URL','AI_MODEL','AI_FIGURE_MODEL','AI_API_KEY'] as const;
 const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 const originalFetch=globalThis.fetch;
 const title='Neutrophil spatial patterns in breast cancer';
 const abstract='Tumor-proximal neutrophils enhanced MHC I expression and improved immuno\u00ad\ntherapy response in tu\u00ad\nmor-proximal areas.';
 const parsed={
  pages:[
   {page:1,text:`${title}\nDOI: 10.1234/neutrophil.2026`},
   {page:2,text:`SUMMARY\n${abstract}`},
  ],
  metadata:{title:'',author:'',subject:''},
  sha256:'a'.repeat(64),
 };
 let responseAbstract=abstract.replace(/\u00ad\s*/g,'');
 try{
  Object.assign(process.env,{
   AI_PROVIDER:'compatible',AI_BASE_URL:'https://models.example/v1',AI_MODEL:'test',AI_FIGURE_MODEL:'test-vision',AI_API_KEY:'test',
  });
  globalThis.fetch=async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({
   title,authors:['A. Author'],abstract:responseAbstract,journal:'Test journal',publication_date:'2026',doi:'10.1234/neutrophil.2026',pmid:'',
  })}}]});
  const paper=await paperFromUploadedPdf(parsed);
  assert.equal(paper.abstract,responseAbstract);
  assert.equal(paper.doi,'10.1234/neutrophil.2026');

  responseAbstract=abstract.replace(/\u00ad\s*/g,'').replace('improved','worsened');
  await assert.rejects(paperFromUploadedPdf(parsed),/作者摘要无法与 PDF 原文核对/);
 }finally{
  globalThis.fetch=originalFetch;
  for(const key of keys){
   const value=previous[key];
   if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
 }
});
