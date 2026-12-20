#pragma once
#include <ApplicationServices/ApplicationServices.h>
// Only send a Return down/up pair to the verified *application* object.
// This API is deprecated. Unlike a global keystroke, it takes an AX app target.
// Never fall back to another API or a global event if the operation fails.
static inline AXError PairReturn(AXUIElementRef application, pid_t expected) {
    pid_t actual = -1;
    if (!application || expected <= 1 ||
        AXUIElementGetPid(application,&actual) != kAXErrorSuccess || actual != expected)
        return kAXErrorIllegalArgument;
    CFTypeRef role = NULL;
    AXError read = AXUIElementCopyAttributeValue(application,kAXRoleAttribute,&role);
    int ok = read == kAXErrorSuccess && role && CFEqual(role,kAXApplicationRole);
    if (role) CFRelease(role);
    if (!ok) return kAXErrorInvalidUIElement;
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    AXError down = AXUIElementPostKeyboardEvent(application,13,36,true);
    AXError up = AXUIElementPostKeyboardEvent(application,13,36,false);
#pragma clang diagnostic pop
    return down != kAXErrorSuccess ? down : up;
}
