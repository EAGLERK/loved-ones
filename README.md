# Loved Ones

Build a cake layer by layer and send it to someone for Christmas or New Year. They get a link and unwrap it in their browser, no app needed.

Live: https://loved-ones-gifts.vercel.app

1. **Create:** stack up to four sponge layers, and pick the flavour, shape and size.
2. **Customise:** icing, edge, toppings, a message, and piping by hand.
3. **Send:** who it is for, when they can open it, and the wrapping paper, then share the link.

Drag the table to turn the cake; the camera circles it.

## Run it

```
cd app
npm install
npm run dev
```

The gift lives entirely in the link (`#/open/<token>`), so there is no server or database.

`blender/` holds the scripts that render the tabletop texture and backdrops in `app/public/media`.
