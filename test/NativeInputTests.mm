// Test the actual app-local classifier with in-memory events. There is
// no event posting, app activation, global monitoring or physical input.
#include <node_api.h>
#undef NAPI_MODULE
#define NAPI_MODULE(name,initializer)
#include "../native/Input.mm"
#include <cassert>
#include <cstdio>
int main(){
  @autoreleasepool {
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
    auto key=[](unsigned code,NSEventModifierFlags flags=0) {
      return [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint
          modifierFlags:flags timestamp:0.0 windowNumber:0 context:nil
          characters:@"x" charactersIgnoringModifiers:@"x" isARepeat:NO keyCode:code];
    };
    NSEvent *event=key(7);
    assert(event.CGEvent);
    const auto pid=CGEventGetIntegerValueField(event.CGEvent,kCGEventSourceUnixProcessID);
    assert(pid>0);
    assert(route(event)==event&&pending.empty());
    for(int side=0;side<2;side++){
      targets[side].pid=static_cast<pid_t>(pid);
      assert(!route(event)&&pending.size()==1);
      const auto &off=pending.front();
      assert(off.kind==15&&off.lane==side&&!off.typed&&off.flags==0&&off.count==0);
      pending.clear();
      targets[side].typing=true;
      assert(!route(event)&&pending.size()==1);
      assert(pending.front().kind==13&&[pending.front().typed isEqualToString:@"x"]);
      pending.clear();
      assert(!route(key(9,NSEventModifierFlagCommand))&&pending.size()==1);
      assert(pending.front().kind==13&&!pending.front().typed);
      pending.clear();
      assert(!route(key(18,NSEventModifierFlagCommand|NSEventModifierFlagOption))&&pending.empty());
      assert(!route(key(18,NSEventModifierFlagCommand))&&pending.size()==1);
      assert(pending.front().kind==14&&!pending.front().typed);
      pending.clear();
      targets[side].typing=false;
      int n=0;
      for(auto type:{NSEventTypeLeftMouseDown,NSEventTypeLeftMouseDragged,NSEventTypeLeftMouseUp,NSEventTypeMouseMoved}){
        NSEvent *e=[NSEvent mouseEventWithType:type location:NSMakePoint(55.0,66.0) modifierFlags:0
          timestamp:0 windowNumber:0 context:nil eventNumber:1 clickCount:1 pressure:0.5];
        assert(!route(e)&&pending.size()==1);
        assert(pending.front().kind==++n&&pending.front().lane==side&&!pending.front().typed);
        pending.clear();
      }
      targets[side].pid=0;
    }
    puts("PASS both native routes, four pointer kinds, ordinary keyboard passthrough, payload-free typing-off and paste, operator shortcuts");
  }
  return 0;
}
