import {dirname,join} from 'node:path';

// 冻结清单包含当时的说明和测试本身，须对照归档原件，不能拿当前测试替代。
// 发布图、脚本和样式始终从本次检出读取，不能用归档版本掩盖回归。
export function sourcePath(root,relative){
  const archive=process.env.BOX_ART_SOURCE_DIR;
  const parts=relative.split(/[\\/]/);
  if(parts.includes('..'))throw new Error('资料路径不得越出项目目录');
  if(archive&&parts[0]==='art-source')return join(archive,...parts.slice(1));
  if(archive&&/^(?:docs\/EPISODE2-[A-Z0-9-]+\.md|tests\/episode2-[a-z0-9-]+\.test\.mjs)$/.test(parts.join('/'))){
    return join(dirname(archive),...parts);
  }
  return join(root,relative);
}
