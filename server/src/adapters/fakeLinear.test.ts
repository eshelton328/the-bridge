import { createFakeLinear } from './fakeLinear.ts'
import { contractQueues, contractTeams, linearPortContract } from './linearPortContract.ts'

linearPortContract(() => createFakeLinear(contractTeams, contractQueues))
