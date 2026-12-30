import {pipeline,env} from '@huggingface/transformers';
env.cacheDir='raw/models';
env.allowRemoteModels=process.argv.includes('--download');
let pending;
export async function embed(texts){
 const model=await (pending??=pipeline('feature-extraction','Xenova/paraphrase-multilingual-MiniLM-L12-v2',{dtype:'q8',session_options:{intraOpNumThreads:3}}));
 const result=await model(texts.map(t=>t.slice(0,230)),{pooling:'mean',normalize:true});
 return result.tolist();
}
if(process.argv.includes('--download'))console.log('dimension',(await embed(['소설의 주제와 갈등']))[0].length);
