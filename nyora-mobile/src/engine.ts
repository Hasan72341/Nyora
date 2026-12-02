import { engine as native } from '@nyora/engine';
import { requireApi } from './compatibility';
const metadata = requireApi(native.metadata);
function checked<Args extends unknown[], Result>(call: (...args: Args) => Promise<Result>) {
  return async (...args: Args) => {
    await metadata();
    return call(...args);
  };
}
export const engine = {
  metadata,
  catalogue: checked(native.catalogue),
  popular: checked(native.popular),
  latest: checked(native.latest),
  search: checked(native.search),
  details: checked(native.details),
  pages: checked(native.pages),
  downloadImage: checked(native.downloadImage),
  verifySource: checked(native.verifySource),
};
