'use client';

import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';

interface ResizablePanelsProps {
  cameraFeed: React.ReactNode;
  console: React.ReactNode;
  testCases: React.ReactNode;
}

const ResizablePanels: React.FC<ResizablePanelsProps> = ({
  cameraFeed,
  console,
  testCases,
}) => {
  return (
    <PanelGroup direction="vertical">
      <Panel defaultSize={50}>{cameraFeed}</Panel>
      <PanelResizeHandle className="h-2 bg-slate-800 transition-colors hover:bg-slate-700" />
      <Panel defaultSize={50}>
        <PanelGroup direction="horizontal">
          <Panel defaultSize={50}>{console}</Panel>
          <PanelResizeHandle className="w-2 bg-slate-800 transition-colors hover:bg-slate-700" />
          <Panel defaultSize={50}>{testCases}</Panel>
        </PanelGroup>
      </Panel>
    </PanelGroup>
  );
};

export default ResizablePanels;
