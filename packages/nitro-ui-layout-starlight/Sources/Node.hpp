#pragma once

#include "core/renderer/starlight/layout/layout_object.h"
#include <NitroLayout/Layout.h>

namespace sl = lynx::starlight;

struct NLNode final : sl::LayoutObject {
  explicit NLNode(float pixelsPerPoint);
  void requestInitialFrame() {
    // Pixel rounding clears the new-layout bit if the solved frame is unchanged.
    if (is_layout_occurred) {
      is_layout_occurred = false;
      MarkHasNewLayout();
    }
  }
  // Applies the declared width and height to the engine: `max-content` where an auto size must lay out as content, the
  // declared value otherwise. Call it whenever the declared size, the aspect ratio, the position, the parent or the parent's
  // direction or overflow changes.
  void updateSize();

  sl::LayoutComputedStyle style;
  sl::NLength width = sl::NLength::MakeAutoNLength();
  sl::NLength height = sl::NLength::MakeAutoNLength();
  bool scrolls = false;
  // NLSetWebSizing: this node's auto size on its parent's main axis is its content size, as in CSS.
  bool webSizing = false;
  NLMeasureCallback measure = nullptr;
  void* measureContext = nullptr;
  NLFrameCallback applyFrame = nullptr;
  void* frameContext = nullptr;
  sl::Constraints previousConstraints;
};
