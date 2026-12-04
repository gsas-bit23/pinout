// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {RateLimitedVault} from "./RateLimitedVault.sol";
import {RateLimiterPinout} from "./RateLimiterPinout.sol";

interface ITransistors {
    function mintPrice() external view returns (uint256);
    function protocolFee() external view returns (uint256);
    function mint(uint256 id, uint256 amount) external payable;
}

interface IProcessor {
    function TAPEOUT_FEE() external view returns (uint256);
    function tapeout(bytes calldata netlist, uint32 nIn, uint32 nOut) external payable returns (uint256);
}

/// Mints, tapes out and uses the rate limiter on a local fork. Nothing reaches mainnet.
contract RateLimitedVaultTest is Test {
    ITransistors constant TRANSISTORS = ITransistors(0x0F7E9ed401Fe35010eBC4d021a204bA031A23194);
    IProcessor constant PROCESSOR = IProcessor(0x60918C204F3c94630D3D793738Fc36293c8405D6);

    RateLimitedVault vault;
    uint256 circuitId;
    address alice = makeAddr("alice");

    function setUp() public {
        if (address(PROCESSOR).code.length == 0) return;
        address builder = makeAddr("builder");
        vm.deal(builder, 1 ether);
        vm.startPrank(builder);
        uint256 price = TRANSISTORS.mintPrice();
        uint256 fee = TRANSISTORS.protocolFee();
        TRANSISTORS.mint{value: price * 24 + fee}(0, 24);
        TRANSISTORS.mint{value: price * 2 + fee}(1, 2);
        bytes memory netlist = vm.parseJsonBytes(vm.readFile("examples/rate-limiter/netlist.json"), ".netlist");
        circuitId = PROCESSOR.tapeout{value: PROCESSOR.TAPEOUT_FEE()}(netlist, 2, 3);
        vm.stopPrank();

        vault = new RateLimitedVault(address(PROCESSOR), circuitId, 1 hours);
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        vault.deposit{value: 1 ether}();
    }

    modifier onlyFork() {
        vm.skip(address(PROCESSOR).code.length == 0);
        _;
    }

    function test_liveMatchesCompiledForEveryStateAndInput() public onlyFork {
        for (uint256 k; k < 16; ++k) {
            RateLimiterPinout.Inputs memory i = RateLimiterPinout.unpackInputs(k & 3);
            (uint256 s1, RateLimiterPinout.Outputs memory a) =
                RateLimiterPinout.stepAt(address(PROCESSOR), circuitId, k >> 2, i);
            (uint256 s2, RateLimiterPinout.Outputs memory b) = RateLimiterPinout.stepCompiled(k >> 2, i);
            assertEq(s1, s2);
            assertEq(RateLimiterPinout.packOutputs(a), RateLimiterPinout.packOutputs(b));
        }
    }

    function test_fourthWithdrawalWaitsForNextWindow() public onlyFork {
        vm.startPrank(alice);
        assertEq(vault.remaining(alice), 3);
        vault.withdraw(0.1 ether);
        vault.withdrawCompiled(0.1 ether); // both modes share one counter
        vault.withdraw(0.1 ether);
        assertEq(vault.remaining(alice), 0);

        uint256 retryAt = block.timestamp + 1 hours;
        vm.expectRevert(abi.encodeWithSelector(RateLimitedVault.RateLimited.selector, retryAt));
        vault.withdraw(0.1 ether);
        vm.expectRevert(abi.encodeWithSelector(RateLimitedVault.RateLimited.selector, retryAt));
        vault.withdrawCompiled(0.1 ether);

        vm.warp(retryAt);
        vault.withdraw(0.1 ether);
        assertEq(vault.remaining(alice), 2);
        assertEq(alice.balance, 0.4 ether);
    }

    function test_cannotWithdrawMoreThanBalance() public onlyFork {
        vm.prank(alice);
        vm.expectRevert();
        vault.withdraw(2 ether);
    }

    function test_rejectsAnotherCircuit() public onlyFork {
        vm.expectRevert();
        new RateLimitedVault(address(PROCESSOR), 1, 1 hours);
    }
}
