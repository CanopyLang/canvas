# canopy/canvas

Declarative Canvas 2D drawing API for Canopy. Build drawing scenes as pure data and render them to a canvas element with automatic HiDPI scaling.

## Overview

This package provides a type-safe, declarative interface to the HTML Canvas 2D API. Instead of calling imperative drawing methods, you describe what to draw as data structures, and the runtime handles rendering via a custom element.

## Modules

| Module | Description |
|--------|-------------|
| `Canvas` | Core types (`Renderable`, `Setting`, `Texture`), `toHtml`, `shapes`, `text`, `image`, `group`, `clear` |
| `Canvas.Shape` | Shape primitives: `rect`, `roundRect`, `circle`, `arc`, `ellipse`, `path` with segments |
| `Canvas.Text` | Text settings: `font`, `align`, `baseLine`, `direction`, `maxWidth` |
| `Canvas.Style` | Colors, fill/stroke, gradients, patterns, line appearance, shadows, alpha, compositing, clipping |
| `Canvas.Transform` | 2D transforms: `translate`, `rotate`, `scale`, `transform`, `rotateAround`, `scaleAround` |
| `Canvas.Image` | Texture loading, image drawing (clipped/scaled/sized), pixel manipulation (`mapPixels`, `grayscale`, `invert`) |
| `Canvas.Events` | Mouse and touch events with coordinate mapping: `onClick`, `onMouseMove`, `onWheel`, touch events |

## Quick Example

```canopy
import Canvas
import Canvas.Shape
import Canvas.Style
import Html exposing (Html)

view : Html msg
view =
    Canvas.toHtml ( 600, 400 ) []
        [ Canvas.clear ( 0, 0 ) 600 400
        , Canvas.shapes
            [ Canvas.Style.fill (Canvas.Style.rgb 220 50 50) ]
            [ Canvas.Shape.encode (Canvas.Shape.rect ( 50, 50 ) 150 100) ]
        , Canvas.shapes
            [ Canvas.Style.stroke (Canvas.Style.rgb 50 50 220)
            , Canvas.Style.lineWidth 3
            ]
            [ Canvas.Shape.encode (Canvas.Shape.circle ( 350, 150 ) 80) ]
        , Canvas.text
            [ Canvas.Style.fill (Canvas.Style.rgb 0 0 0)
            , Canvas.Text.font { size = 20, family = "sans-serif" }
            ]
            ( 300, 380 )
            "Canvas Drawing Demo"
        ]
```

## Events

Canvas events are passed as HTML attributes to `Canvas.toHtml`:

```canopy
Canvas.toHtml ( 800, 600 )
    [ Canvas.Events.onClick (\pt -> CanvasClicked pt)
    , Canvas.Events.onMouseMove (\pt -> MouseMoved pt)
    ]
    [ ... ]
```

## HiDPI Support

The canvas automatically handles `devicePixelRatio` scaling. Drawing coordinates use logical pixels; the backing store is scaled for sharp rendering on Retina and other HiDPI displays.

## Pixel Manipulation

```canopy
grayscaled = Canvas.Image.grayscale imageData
inverted = Canvas.Image.invert imageData
custom = Canvas.Image.mapPixels (\px -> { px | r = 255 - px.r }) imageData
```
