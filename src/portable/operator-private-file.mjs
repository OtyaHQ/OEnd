// Trusted local operator files only. No symlinks, public modes, or unbounded reads.
import {openSync,closeSync,readFileSync,fstatSync,constants} from "node:fs";
export function readOperatorPrivateFile(path,max){
  if(typeof path!=="string"||!path.startsWith("/"))throw new Error("Absolute private file required");
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const s=fstatSync(fd);
    if(!s.isFile()||s.uid!==process.getuid()||(s.mode&0o077)||s.size>max)throw new Error("Unsafe operator file");
    const value=readFileSync(fd,"utf8");
    if(Buffer.byteLength(value)>max)throw new Error("Operator file too large");
    return value;
  }finally{closeSync(fd);}
}
export function readOperatorKey(file){
  const key=readOperatorPrivateFile(file,128).trim();
  if(!/^[a-f0-9]{64}$/.test(key))throw new Error("Invalid private key file");
  return key;
}
