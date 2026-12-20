// The only event source is this browser's AppKit queue. No global event
// tap, accessibility permission, system keyboard history or cross-process injection.
// Text is transient. Only a verified sender with typing enabled can supply it.
#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>
#include <IOKit/hidsystem/IOLLEvent.h>
#include <node_api.h>
#include "ShiftRoute.hpp"
#include <array>
#include <algorithm>
#include <deque>
#include <cmath>
#include <cstring>
#include <string>

@interface ArrowLayer : NSView
@property(nonatomic) BOOL pressing;
@property(nonatomic) NSInteger side;
@property(nonatomic) NSPoint tip;
@end

@implementation ArrowLayer
- (BOOL)isFlipped { return YES; }
- (BOOL)isOpaque { return NO; }
- (BOOL)acceptsFirstResponder { return NO; }
- (NSView *)hitTest:(NSPoint)p { return nil; }
- (BOOL)accessibilityIsIgnored { return YES; }
- (void)drawRect:(NSRect)r {
  if (self.hidden) return;
  [NSGraphicsContext saveGraphicsState];
  NSAffineTransform *xf=[NSAffineTransform transform];
  [xf translateXBy:self.tip.x yBy:self.tip.y]; [xf concat];
  NSColor *shade=self.side==0 ? [NSColor colorWithSRGBRed:.017 green:.344 blue:.842 alpha:1] :
                                [NSColor colorWithSRGBRed:.78 green:.245 blue:.023 alpha:1];
  if (self.pressing) {
    NSBezierPath *ring=[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(-13,-13,26,26)];
    [[shade colorWithAlphaComponent:.25] setFill]; [ring fill];
    [[NSColor whiteColor] setStroke]; ring.lineWidth=4; [ring stroke];
    [shade setStroke]; ring.lineWidth=2; [ring stroke];
  }
  NSBezierPath *p=[NSBezierPath bezierPath];
  p.lineJoinStyle=NSLineJoinStyleRound;
  [p moveToPoint:NSMakePoint(0,0)];
  for (NSPoint pt : std::array<NSPoint,6>{{{4,26},{10,19},{15,29},{20,26},{15,17},{25,16}}})
    [p lineToPoint:pt];
  [p closePath]; [[NSColor whiteColor] setStroke]; p.lineWidth=3.8; [p stroke];
  [shade setFill]; [p fill];
  double dx=(self.tip.x > self.bounds.size.width-53)? -28:26;
  double dy=(self.tip.y > self.bounds.size.height-48)? -24:25;
  NSBezierPath *badge=[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(dx-11,dy-11,22,22)];
  [NSColor.whiteColor setStroke]; badge.lineWidth=3.3; [badge stroke]; [shade setFill]; [badge fill];
  NSString *letter=self.side==0 ? @"A":@"B";
  NSDictionary *a=@{NSFontAttributeName:[NSFont systemFontOfSize:13 weight:NSFontWeightBold],
                    NSForegroundColorAttributeName:NSColor.whiteColor};
  NSSize sz=[letter sizeWithAttributes:a];
  [letter drawAtPoint:NSMakePoint(dx-sz.width/2,dy-sz.height/2) withAttributes:a];
  [NSGraphicsContext restoreGraphicsState];
}
@end

namespace {
struct Sample {
    int lane, pid, kind, flags, count;
    double x, y, t, dx, dy;
    int hit;
    NSPoint local[2];
    int toolbar=-1;
    NSString * __strong typed=nil;
};
struct Target {
    __weak NSWindow *window=nil;
    ArrowLayer *arrow=nil;
    double top=0;
    pid_t pid=0;
    bool instrument=false, editing=false, playing=false;
    bool typing=false;
    ShiftRoute shift;
    PlayRoute play;
};
Target targets[2];
id localMonitor=nil;
std::deque<Sample> pending;
bool overflowing=false;

double uptime(){return NSProcessInfo.processInfo.systemUptime*1000;}
static int number(napi_env env,napi_value v) { int32_t n=0; napi_get_value_int32(env,v,&n);return n; }
static double decimal(napi_env env,napi_value v){double n=0;napi_get_value_double(env,v,&n);return n;}
static napi_value nilResult(napi_env env){napi_value v;napi_get_undefined(env,&v);return v;}
static napi_value numeric(napi_env env,double n){napi_value v;napi_create_double(env,n,&v);return v;}
static napi_value fail(napi_env env,const char* message){napi_throw_error(env,nullptr,message);return nullptr;}

void store(Sample sample) {
   if(pending.size()>=256){pending.clear();overflowing=true;}
   if(!overflowing)pending.push_back(sample);
}
NSEvent *route(NSEvent *event) {
   CGEventRef cg=event.CGEvent;
   if(!cg) return event;
   const pid_t pid=static_cast<pid_t>(CGEventGetIntegerValueField(cg,kCGEventSourceUnixProcessID));
   if(pid<=0) return event;
   int lane=targets[0].pid==pid?0:targets[1].pid==pid?1:-1;
   if(lane<0)return event;  // Ordinary mice and the user's keyboard are outside this path.
   if(event.type==NSEventTypeFlagsChanged||event.type==NSEventTypeKeyDown||event.type==NSEventTypeKeyUp){
      // Never inspect characters from a physical keyboard, outside this app,
      // or for an instrument. The receiver is independent of the event source.
      const auto f=event.modifierFlags;
      NSWindow *w=event.window?:NSApp.keyWindow;
      const int hit=!w?-1:(w==targets[0].window?0:(w==targets[1].window?1:-1));
      const bool chord=f&(NSEventModifierFlagCommand|NSEventModifierFlagControl|NSEventModifierFlagOption);
      // An event sent to this process can have no key window. Do not
      // redirect a sheet, a non-instrument web page or another application.
      auto &owner=targets[lane];
      const bool local=!w||hit>=0;
      const int flags=((f&NSEventModifierFlagOption)?1:0)|((f&NSEventModifierFlagControl)?2:0)|
                      ((f&NSEventModifierFlagCommand)?4:0)|((f&NSEventModifierFlagShift)?8:0);
      if(local&&event.type!=NSEventTypeFlagsChanged&&pairShortcut(event.keyCode,flags))return nil;
      if(local&&event.type!=NSEventTypeFlagsChanged&&tabChord(event.keyCode,flags)){
         if(event.type==NSEventTypeKeyDown&&!event.isARepeat)
            store({lane,pid,14,flags,int(event.keyCode),0,0,uptime(),0,0,hit,{{0,0},{0,0}}});
         return nil;
      }
      if(local&&owner.typing){
         // Ordinary editing is delivered as one complete stroke per keyDown.
         // The rest of the matched stroke must not reach AppKit's key window.
         if(event.type==NSEventTypeKeyDown){
            Sample item={lane,pid,13,flags,int(event.keyCode),0,0,uptime(),0,0,hit,{{0,0},{0,0}}};
            if(!(flags&6)){
               NSString *s=event.characters;
               if(s.length>0&&s.length<=4096)item.typed=[s copy];
            }
            store(item);
         }
         return nil;
      }
      // On a fresh result or while changing tabs, unmatched typing must
      // never fall through to the key window. Preserve the emergency stops.
      if(local&&!owner.instrument&&event.keyCode!=53&&!(flags==4&&event.keyCode==47)){
         // Report only that this sender tried to type. Never copy a keycode,
         // modifiers or characters when ordinary website typing is disabled.
         if(event.type==NSEventTypeKeyDown&&!event.isARepeat)
            store({lane,pid,15,0,0,0,0,uptime(),0,0,hit,{{0,0},{0,0}}});
         return nil;
      }
      const bool receiver=!w||(hit>=0&&(targets[hit].instrument||targets[hit].typing));
      if(event.keyCode!=56&&event.keyCode!=60){
         if(event.type==NSEventTypeFlagsChanged||(!owner.playing&&!owner.play.held))
           return hit>=0&&targets[hit].typing?nil:event;
         const int token=playToken(event.keyCode);
         if(!token)return hit>=0&&targets[hit].typing?nil:event;
         const bool down=event.type==NSEventTypeKeyDown;
         const int kind=owner.play.edge(token,down,owner.playing&&receiver,chord,down&&event.isARepeat);
         if(!kind)return hit>=0&&targets[hit].typing?nil:event;
         store({lane,pid,kind,0,token,0,0,uptime(),0,0,hit,{{0,0},{0,0}}});
         return nil;
      }
      const bool right=event.keyCode==60;
      bool down=event.type==NSEventTypeKeyDown;
      if(event.type==NSEventTypeFlagsChanged){
         auto device=f&(NX_DEVICELSHIFTKEYMASK|NX_DEVICERSHIFTKEYMASK);
         down=(f&NSEventModifierFlagShift)&&(!device||bool(device&(right?NX_DEVICERSHIFTKEYMASK:NX_DEVICELSHIFTKEYMASK)));
      }
      const int kind=owner.shift.edge(right,down,owner.instrument,receiver,owner.editing,chord);
      if(!kind)return hit>=0&&targets[hit].typing?nil:event;
      store({lane,pid,kind,0,right?2:1,0,0,uptime(),0,0,hit,{{0,0},{0,0}}});
      return nil;
   }
   NSPoint global=event.window?[event.window convertPointToScreen:event.locationInWindow]:event.locationInWindow;
   int hit=-1,toolbar=-1;
   NSPoint points[2]={{-1,-1},{-1,-1}};
   for(int i=0;i<2;i++) {
      NSWindow *w=targets[i].window;
      if(!w||!w.isVisible||w.isMiniaturized)continue;
      NSView *view=w.contentView;
      NSPoint q=[view convertPoint:[w convertPointFromScreen:global] fromView:nil];
      const double yy=view.isFlipped?q.y:view.bounds.size.height-q.y;
      points[i]=NSMakePoint(q.x,yy-targets[i].top);
      if(q.x>=0 && q.x<view.bounds.size.width && yy>=0 && yy<view.bounds.size.height){
        if((hit<0&&toolbar<0)||w==event.window){
          hit=yy>=targets[i].top?i:-1;
          toolbar=hit<0?i:-1;
        }
      }
   }
   int kind=0;
   switch(event.type){
     case NSEventTypeLeftMouseDown:kind=1;break;
     case NSEventTypeLeftMouseDragged:kind=2;break;
     case NSEventTypeLeftMouseUp:kind=3;break;
     case NSEventTypeMouseMoved:kind=4;break;
     case NSEventTypeScrollWheel:kind=5;break;
     case NSEventTypeRightMouseDown:kind=6;break;
     case NSEventTypeRightMouseDragged:kind=7;break;
     case NSEventTypeRightMouseUp:kind=8;break;
     default:return event;
   }
   const auto f=event.modifierFlags;
   int flags= ((f&NSEventModifierFlagOption)?1:0)|((f&NSEventModifierFlagControl)?2:0)|
              ((f&NSEventModifierFlagCommand)?4:0)|((f&NSEventModifierFlagShift)?8:0);
   double dx=0,dy=0;
   if(kind==5){
      double factor=event.hasPreciseScrollingDeltas?-1:-34;
      dx=event.scrollingDeltaX*factor;dy=event.scrollingDeltaY*factor;
   }
   int clicks=kind==1||kind==3||kind==6||kind==8?int(event.clickCount):0;
   store({lane,pid,kind,flags,clicks,points[lane].x,points[lane].y,uptime(),dx,dy,hit,{points[0],points[1]},toolbar});
   // Consume matching events only within our browser. No duplicate physical
   // event may start another page's drag or prematurely release a note.
   return nil;
}

napi_value attach(napi_env env,napi_callback_info info) {
  napi_value args[3];size_t n=3;napi_get_cb_info(env,info,&n,args,nullptr,nullptr);
  if(n!=3||![NSThread isMainThread])return fail(env,"Attach on the main thread");
  int lane=number(env,args[0]);
  void *data=nullptr;size_t size=0;
  if(lane<0||lane>1||napi_get_buffer_info(env,args[1],&data,&size)!=napi_ok||size!=sizeof(void *))
    return fail(env,"Invalid native window handle");
  void *ptr=nullptr;std::memcpy(&ptr,data,sizeof(ptr));
  NSView *view=(__bridge NSView *)ptr;
  NSWindow *win=view.window;
  if(!win||!win.contentView)return fail(env,"Window is not ready");
  Target &dest=targets[lane];
  [dest.arrow removeFromSuperview];dest.window=win;dest.top=decimal(env,args[2]);
  dest.instrument=false;dest.editing=false;dest.playing=false;dest.typing=false;dest.shift={};dest.play={};
  win.acceptsMouseMovedEvents=YES;
  NSView *base=win.contentView;
  ArrowLayer *layer=[[ArrowLayer alloc] initWithFrame:base.bounds];
  layer.side=lane; layer.hidden=YES; layer.wantsLayer=YES;
  layer.layer.zPosition=900; layer.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
  layer.accessibilityElement=NO;
  [base addSubview:layer positioned:NSWindowAbove relativeTo:nil]; dest.arrow=layer;
  if(!localMonitor){
    NSEventMask mask=NSEventMaskLeftMouseDown|NSEventMaskLeftMouseDragged|NSEventMaskLeftMouseUp|
      NSEventMaskRightMouseDown|NSEventMaskRightMouseDragged|NSEventMaskRightMouseUp|
      NSEventMaskMouseMoved|NSEventMaskScrollWheel|NSEventMaskFlagsChanged|NSEventMaskKeyDown|NSEventMaskKeyUp;
    localMonitor=[NSEvent addLocalMonitorForEventsMatchingMask:mask handler:^NSEvent *(NSEvent *e){return route(e);}];
  }
  return numeric(env,win.windowNumber);
}

// Keep the sender assignments and arrow layers when the toolbar height changes.
napi_value inset(napi_env env,napi_callback_info info){
  napi_value arg;size_t n=1;napi_get_cb_info(env,info,&n,&arg,nullptr,nullptr);
  if(n!=1||![NSThread isMainThread])return fail(env,"Expected a toolbar height");
  const int top=number(env,arg);
  if(top<=0||top>200)return fail(env,"Invalid toolbar height");
  for(auto &d:targets)d.top=top;
  // Coordinates recorded before the resize are stale. Keep releases and keys.
  pending.erase(std::remove_if(pending.begin(),pending.end(),[](const Sample &s){
    return s.kind>=1&&s.kind<=8&&s.kind!=3&&s.kind!=8;
  }),pending.end());
  return nilResult(env);
}

napi_value pair(napi_env env,napi_callback_info info) {
  napi_value args[2];size_t n=2;napi_get_cb_info(env,info,&n,args,nullptr,nullptr);
  if(n!=2)return fail(env,"Expected two PID values");
  pid_t a=number(env,args[0]),b=number(env,args[1]);
  if(a<0||b<0||(a>0&&a==b))return fail(env,"Each active window requires a different sender");
  if(a!=targets[0].pid||b!=targets[1].pid){
    if(a!=targets[0].pid){targets[0].shift={};targets[0].play={};targets[0].playing=false;}
    if(b!=targets[1].pid){targets[1].shift={};targets[1].play={};targets[1].playing=false;}
    pending.clear(); overflowing=false;targets[0].pid=a;targets[1].pid=b;
  }
  return nilResult(env);
}

napi_value scope(napi_env env,napi_callback_info info){
  napi_value args[5];size_t n=5;napi_get_cb_info(env,info,&n,args,nullptr,nullptr);
  if(n<4)return fail(env,"Expected window, instrument, address and play state");
  int k=number(env,args[0]);
  if(k<0||k>1)return fail(env,"Invalid scope");
  targets[k].instrument=number(env,args[1])!=0;
  targets[k].editing=number(env,args[2])!=0;
  targets[k].playing=targets[k].instrument&&!targets[k].editing&&number(env,args[3])!=0;
  targets[k].typing=n==5&&!targets[k].instrument&&number(env,args[4])!=0;
  return nilResult(env);
}

// Pull samples from JavaScript. No JavaScript runs inside NSApplication.sendEvent.
napi_value pull(napi_env env,napi_callback_info) {
  if(pending.empty()&&!overflowing)return nilResult(env);
  napi_value arr;napi_create_array_with_length(env,pending.size()+1,&arr);
  napi_set_element(env,arr,0,numeric(env,overflowing?-1:uptime()));overflowing=false;
  uint32_t i=1;
  for(const auto &e:pending){
    napi_value line;napi_create_array_with_length(env,16,&line);uint32_t j=0;
    const double fields[]={double(e.lane),double(e.pid),double(e.kind),e.x,e.y,e.t,double(e.flags),double(e.count),e.dx,e.dy,
       double(e.hit),e.local[0].x,e.local[0].y,e.local[1].x,e.local[1].y,double(e.toolbar)};
    for(double v:fields)napi_set_element(env,line,j++,numeric(env,v));
    if(e.kind==13&&e.typed.length){
       napi_value payload;
       std::u16string chars(e.typed.length,u'\0');
       [e.typed getCharacters:reinterpret_cast<unichar *>(chars.data()) range:NSMakeRange(0,e.typed.length)];
       napi_create_string_utf16(env,chars.data(),chars.size(),&payload);
       napi_set_element(env,line,16,payload);
    }
    napi_set_element(env,arr,i++,line);
  }
  pending.clear();
  return arr;
}
napi_value coverage(napi_env env,napi_callback_info info){
  // Inspect only our own two windows. Return the number of reachable sample
  // points, never a window owner, application, image, content or window ID.
  napi_value out;napi_create_array_with_length(env,2,&out);
  for(int k=0;k<2;k++){
    Target &d=targets[k];
    NSWindow *w=d.window; NSView *view=w.contentView;
    int mask=0;
    if(w&&w.isVisible&&!w.miniaturized){
      int bit=1;
      for(const NSPoint n:std::array<NSPoint,3>{{{.48,.64},{.24,.36},{.79,.45}}}){
         double y=d.top+(view.bounds.size.height-d.top)*n.y;
         NSPoint p={view.bounds.size.width*n.x,view.isFlipped?y:view.bounds.size.height-y};
         NSPoint g=[w convertPointToScreen:[view convertPoint:p toView:nil]];
         NSInteger hit=[NSWindow windowNumberAtPoint:g belowWindowWithWindowNumber:0];
         if(hit==w.windowNumber)mask|=bit;
         bit<<=1;
      }
    }
    napi_set_element(env,out,k,numeric(env,mask));
  }
  return out;
}
napi_value paint(napi_env env,napi_callback_info info){
  napi_value args[5];size_t n=5;napi_get_cb_info(env,info,&n,args,nullptr,nullptr);
  if(n!=5)return fail(env,"Expected pointer state");
  int k=number(env,args[0]);if(k<0||k>1)return fail(env,"Unknown window");
  auto &d=targets[k]; ArrowLayer *layer=d.arrow;
  layer.hidden=!number(env,args[3]);layer.pressing=number(env,args[4])!=0;
  layer.tip=NSMakePoint(decimal(env,args[1]),decimal(env,args[2])+d.top);
  [layer setNeedsDisplay:YES];
  return nilResult(env);
}
napi_value stop(napi_env env,napi_callback_info) {
  if(localMonitor){[NSEvent removeMonitor:localMonitor];localMonitor=nil;}
  for(auto &d:targets){[d.arrow removeFromSuperview];d.arrow=nil;d.window=nil;d.pid=0;}
  pending.clear();
  return nilResult(env);
}
napi_value init(napi_env env,napi_value exports) {
  napi_property_descriptor props[]={
      {"attach",0,attach,0,0,0,napi_default,0},{"pair",0,pair,0,0,0,napi_default,0},
      {"inset",0,inset,0,0,0,napi_default,0},
      {"pull",0,pull,0,0,0,napi_default,0},{"paint",0,paint,0,0,0,napi_default,0},
      {"coverage",0,coverage,0,0,0,napi_default,0},
      {"scope",0,scope,0,0,0,napi_default,0},
      {"stop",0,stop,0,0,0,napi_default,0}};
  napi_define_properties(env,exports,sizeof(props)/sizeof(*props),props);return exports;
}
}
NAPI_MODULE(NODE_GYP_MODULE_NAME,init)
