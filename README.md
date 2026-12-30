# background-removal-client

Keeps code written for the [`remove.bg`](https://www.npmjs.com/package/remove.bg) npm package working. remove.bg closed its self-service API on December 1, 2026. Its address still answers, with `API Key invalid` (`auth_failed`) for a key it doesn't accept. This package has the same three functions and results, and sends your pictures to the service you choose.

It works with Node 18 and later and installs nothing else.

## Switch

1. Install it under the old name. Your `import` and `require` lines stay as they are.

   ```sh
   npm install remove.bg@github:flintglade-tools/background-removal-client
   ```

   npm 12 refuses packages from GitHub until you allow them. Put `allow-git=root` in your project's `.npmrc` first.

2. Choose a service from the table below and get its key. [Prices, free allowances and where to sign up](https://flintglade.com/background-removal/).

3. Set the service in the environment, and put the new key where your remove.bg key was.

   ```sh
   BACKGROUND_REMOVAL_SERVICE=cutmatte
   ```

You can also pass it with each call:

```js
import { removeBackgroundFromImageFile } from "remove.bg";

await removeBackgroundFromImageFile({
  path: "photo.jpg",
  service: "cutmatte",
  apiKey: process.env.CUTMATTE_KEY,
  size: "full",
  crop: true,
  outputFile: "photo.png",
});
```

There is no default service, so a picture never goes to a company you didn't pick.

## Services

| `service` | Runs | What it can't do |
|---|---|---|
| `api4ai` | API4AI | 3D shadows |
| `cutmatte` | Cutmatte | 3D and car shadows |
| `photoroom` | Photoroom | Take a picture by its URL, `bg_image_url`, `crop_margin`, `scale`, `position`, `roi`, shadows |
| `shortpixel` | ShortPixel | `crop`, `crop_margin`, `scale`, `position`, `roi`, shadows |
| `rembg` | [rembg](https://github.com/danielgatis/rembg) on your own machine, free and without a key | The same as ShortPixel, plus `bg_image_url` and any format but PNG |
| `removebg` | remove.bg, for contracts that still work | |

If you ask a service for something it can't do, the call fails and says which option it was. Some of them would otherwise return an ordinary cutout as if all went well.

**Another service that takes remove.bg requests:** set `BACKGROUND_REMOVAL_ENDPOINT` to its full address, or pass `endpoint`.

## Use your own machine

```sh
pip install "rembg[cpu,cli]"   # Python 3.12 or later
rembg s --host 127.0.0.1 --port 7000 --no-ui
```

Then set `BACKGROUND_REMOVAL_SERVICE=rembg`. The first picture takes longer, because rembg downloads the model. For a rembg server at another address, set `BACKGROUND_REMOVAL_ENDPOINT`, for example `http://10.0.0.5:7000/api/remove`.

The model is `isnet-general-use`, which is under the Apache 2.0 license. Set `REMBG_MODEL` to use [another one](https://github.com/danielgatis/rembg#models), and check its license first: some of them don't allow commercial use.

## Functions

- `removeBackgroundFromImageFile({ path, ... })`
- `removeBackgroundFromImageUrl({ url, ... })`
- `removeBackgroundFromImageBase64({ base64img, ... })`

The options are the ones the old package had: `size`, `type`, `format`, `scale`, `position`, `crop`, `crop_margin`, `roi`, `bg_color`, `bg_image_url`, `channels`, `add_shadow` and `outputFile`. `shadow_type` and `shadow_opacity` are new. [Types and descriptions](index.d.ts).

Each call resolves with `base64img`, `resultWidth`, `resultHeight`, and, where the service sends them, `creditsCharged`, `detectedType` and the rate limit. A failed call rejects with an array of `{ title, code }`, as before.

## Two differences from the old package

- `format` is sent to the service. The old package accepted it and left it out.
- A picture that can't be read or a service that can't be reached rejects with the same kind of array as any other error.

## License

MIT. The functions and options come from [EddyVerbruggen/remove.bg](https://github.com/EddyVerbruggen/remove.bg) by Eddy Verbruggen, also MIT. Made by [Flintglade](https://flintglade.com). Not affiliated with remove.bg or Canva, or with any of the services above.
