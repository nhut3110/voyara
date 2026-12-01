import Ajv, { type ValidateFunction } from "ajv";
import addFormats from "ajv-formats";
import aiToolsContract from "@contracts/ai-tools.json";
const ajv = new Ajv({allErrors:true,strict:false,coerceTypes:false,allowUnionTypes:true});
addFormats(ajv);
export const VALIDATORS = new Map<string, ValidateFunction>();

for (const entry of aiToolsContract) {
  const fnName = entry.function.name;
  const validator = ajv.compile(entry.function.parameters);
  VALIDATORS.set(fnName, validator);
}
