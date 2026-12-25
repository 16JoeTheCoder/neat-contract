import { compileGenome, N_IN, N_OUT } from '../shared/brain';
import type { MatchEnv, MatchResult } from '../shared/match';
import type { EvalJob } from '../shared/trainer';

const input = new Float32Array(N_IN), output = new Float32Array(N_OUT);

export function runMatch(env: MatchEnv, job: EvalJob): MatchResult {
  const brain = compileGenome(job.genome);
  env.reset(job.config);
  do {
    env.sense(input);
    brain.forward(input, output);
  } while (!env.step(output));
  return env.result();
}
