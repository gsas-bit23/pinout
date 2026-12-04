// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {RateLimiterPinout} from "./RateLimiterPinout.sol";

/// @title A vault that lets each owner withdraw at most 3 times per window
/// @notice The rule lives in a TapeOut circuit. `withdraw` asks the live circuit; `withdrawCompiled`
/// runs the same rule as plain code. Both share one counter, so neither is a way around the other.
/// Example code: not audited.
contract RateLimitedVault {
    struct Usage {
        uint64 windowStart;
        uint8 state; // the circuit's two latch bits
    }

    address public immutable processor;
    uint256 public immutable circuitId;
    uint64 public immutable window;

    mapping(address => uint256) public balanceOf;
    mapping(address => Usage) public usage;

    event Deposited(address indexed owner, uint256 amount);
    event Withdrawn(address indexed owner, uint256 amount, uint8 remaining, bool live);

    error NotThisCircuit();
    error RateLimited(uint256 retryAt);
    error TransferFailed();

    /// @dev Checks every state and input, so a wrong circuit id cannot be deployed.
    constructor(address processor_, uint256 circuitId_, uint64 window_) {
        for (uint256 k; k < 16; ++k) {
            RateLimiterPinout.Inputs memory i = RateLimiterPinout.unpackInputs(k & 3);
            (uint256 s1, RateLimiterPinout.Outputs memory a) = RateLimiterPinout.stepAt(processor_, circuitId_, k >> 2, i);
            (uint256 s2, RateLimiterPinout.Outputs memory b) = RateLimiterPinout.stepCompiled(k >> 2, i);
            if (s1 != s2 || a.allow != b.allow || a.remaining != b.remaining) revert NotThisCircuit();
        }
        processor = processor_;
        circuitId = circuitId_;
        window = window_;
    }

    function deposit() external payable {
        balanceOf[msg.sender] += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external {
        _withdraw(amount, true);
    }

    function withdrawCompiled(uint256 amount) external {
        _withdraw(amount, false);
    }

    /// @notice Withdrawals `owner` can still make right now.
    function remaining(address owner) external view returns (uint8) {
        Usage memory u = usage[owner];
        (, RateLimiterPinout.Outputs memory o) =
            RateLimiterPinout.stepCompiled(u.state, RateLimiterPinout.Inputs({call: false, newWindow: _expired(u)}));
        return o.remaining;
    }

    function _expired(Usage memory u) private view returns (bool) {
        return block.timestamp >= uint256(u.windowStart) + window;
    }

    function _withdraw(uint256 amount, bool live) private {
        Usage memory u = usage[msg.sender];
        RateLimiterPinout.Inputs memory i = RateLimiterPinout.Inputs({call: true, newWindow: _expired(u)});

        (uint256 newState, RateLimiterPinout.Outputs memory o) = live
            ? RateLimiterPinout.stepAt(processor, circuitId, u.state, i)
            : RateLimiterPinout.stepCompiled(u.state, i);
        if (!o.allow) revert RateLimited(uint256(u.windowStart) + window);

        usage[msg.sender] = Usage(i.newWindow ? uint64(block.timestamp) : u.windowStart, uint8(newState));
        balanceOf[msg.sender] -= amount;
        emit Withdrawn(msg.sender, amount, o.remaining, live);

        (bool ok,) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
