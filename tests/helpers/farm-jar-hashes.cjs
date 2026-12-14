// SHA-256 values from episode2-multi-seeds/provenance.json. Keep the
// runtime images verifiable in a source checkout without the art workspace.
const fs=require('node:fs'),path=require('node:path');
const hashes={
  potato:'ed02c34d8ec1a455c2dce5bd4a9dc57830bdc66f35b0dfc3b78210972dbae2b5',
  pumpkin:'fd95bc25f70c7a573edcc65420dea38da602591b2bba7a25df52b4c2dae358c9',
  rice:'905285a2b19aa137a6d4ec79820834b37593e7b11505ca49d0906e87a689f0bb',
  apple:'dc33862ad7ebb0d0fa6db1109526777c66bed7d42616fed9ee4bc613f89c6a54'
};
const provenance=path.join(__dirname,'../../art-source/episode2-multi-seeds/provenance.json');
if(fs.existsSync(provenance)){
  const {files}=JSON.parse(fs.readFileSync(provenance,'utf8'));
  for(const [id,sha256]of Object.entries(hashes))require('node:assert/strict').equal(files.find(f=>f.id===id)?.sha256,sha256);
}
module.exports=Object.freeze(hashes);
